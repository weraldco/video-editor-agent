// One voice take per scene, cached by content hash, laid end to end into the timeline HyperFrames
// syncs to. Shape follows danilocasim/video-editor scripts/voiceover-scenes.mjs (MIT), generalised
// over voice engines. Writes into videos/<name>/assets/vo/:
//   <scene>.<wav|mp3> + <scene>.json   the take and its scene-local word timings
//   timeline.json, captions.json, audio.html, retime.plan.json
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { writeAtomic } from "../lib/atomic.ts";
import { readConfig, voiceDefaults, type VoiceEngine as EngineId } from "../lib/config.ts";
import { parseLexicon, speak } from "../lib/lexicon.ts";
import { requireVideo } from "../lib/paths.ts";
import { HYPERFRAMES_VERSION } from "../lib/run.ts";
import { audioTags, bgmTag, buildTimeline, clipsInHtml, parseSceneFile, retimePlan } from "../lib/timeline.ts";
import type { TimedWord } from "../lib/types.ts";
import { ElevenLabsEngine, elevenLabsKeyParts } from "./elevenlabs.ts";
import type { VoiceEngine, VoiceOptions } from "./engine.ts";
import { KokoroEngine, kokoroKeyParts } from "./kokoro.ts";

const LOW_CONFIDENCE = 0.9;

/** A paid call the user has not confirmed with --yes. The message says what would be spent. */
export class PaidCallNotConfirmed extends Error {
  readonly scenes: string[];
  readonly chars: number;
  constructor(message: string, scenes: string[] = [], chars = 0) {
    super(message);
    this.scenes = scenes;
    this.chars = chars;
  }
}

export interface VoiceProjectOptions {
  engine?: EngineId;
  voice?: string;
  model?: string;
  speed?: number;
  only?: string[];
  yes: boolean;
  engineOverride?: VoiceEngine;
}

export interface VoiceReport {
  engine: EngineId;
  scenes: Array<{ id: string; status: "cached" | "generated" | "silent"; words: number; start: number; end: number; confidence?: number }>;
  total: number;
  speechEnd: number;
  edits: number;
  paidChars: number;
  warnings: string[];
}

interface TakeMeta {
  hash: string;
  engine: EngineId;
  written: string;
  audio: string;
  duration: number;
  words: TimedWord[];
}

interface Scene {
  id: string;
  written: string;
  spoken: string;
  silent?: number;
  after?: number;
}

/** Engine identity without constructing it: ElevenLabs must not need a key when every take is cached. */
function engineFor(id: EngineId, override?: VoiceEngine): { id: EngineId; paid: boolean; keyParts(o: VoiceOptions): unknown[]; make(): VoiceEngine } {
  if (override) return { id: override.id, paid: override.paid, keyParts: (o) => override.cacheKeyParts(o), make: () => override };
  return id === "elevenlabs"
    ? { id, paid: true, keyParts: elevenLabsKeyParts, make: () => new ElevenLabsEngine() }
    : { id, paid: false, keyParts: kokoroKeyParts, make: () => new KokoroEngine() };
}

async function readMeta(file: string): Promise<TakeMeta | null> {
  try {
    const meta = JSON.parse(await readFile(file, "utf8")) as TakeMeta;
    return typeof meta.hash === "string" && Array.isArray(meta.words) && typeof meta.audio === "string" ? meta : null;
  } catch {
    return null;
  }
}

async function readScenes(scriptDir: string, lex: Map<string, string>): Promise<Scene[]> {
  const files = existsSync(scriptDir) ? (await readdir(scriptDir)).filter((f) => f.endsWith(".txt")).sort() : [];
  if (!files.length) throw new Error(`No scene scripts in ${scriptDir}/ (expected 01-hook.txt, 02-….txt, …)`);
  const scenes: Scene[] = [];
  for (const file of files) {
    const parsed = parseSceneFile(await readFile(join(scriptDir, file), "utf8"));
    if (!parsed.text && parsed.silent == null) continue;
    scenes.push({ id: basename(file, ".txt"), written: parsed.text, spoken: parsed.text ? speak(parsed.text, lex).spoken : "", silent: parsed.silent, after: parsed.after });
  }
  return scenes;
}

export async function voiceProject(name: string, o: VoiceProjectOptions): Promise<VoiceReport> {
  const dir = requireVideo(name);
  const cfg = await readConfig(name);
  const engineId: EngineId = o.engine ?? o.engineOverride?.id ?? cfg.voice.engine;
  const base = cfg.voice.engine === engineId ? cfg.voice : voiceDefaults(engineId);
  const opts: VoiceOptions = { voice: o.voice ?? base.id, model: o.model ?? base.model, speed: o.speed ?? base.speed };
  const engine = engineFor(engineId, o.engineOverride);

  const scriptDir = join(dir, "script");
  const lexFile = join(scriptDir, "lexicon.yaml");
  const lex = existsSync(lexFile) ? parseLexicon(await readFile(lexFile, "utf8")) : new Map<string, string>();
  const scenes = await readScenes(scriptDir, lex);
  const only = new Set(o.only ?? []);
  for (const id of only) if (!scenes.some((s) => s.id === id)) throw new Error(`--only ${id}: no script/${id}.txt`);

  const voDir = join(dir, "assets", "vo");
  const hashOf = (s: Scene) => createHash("sha1").update(JSON.stringify([engine.id, s.spoken, ...engine.keyParts(opts), HYPERFRAMES_VERSION])).digest("hex");

  // Decide every scene before generating any, so a paid run can be refused with nothing written.
  const plan: Array<{ scene: Scene; hash: string; cached: TakeMeta | null }> = [];
  for (const scene of scenes) {
    if (scene.silent != null) {
      plan.push({ scene, hash: "", cached: null });
      continue;
    }
    const hash = hashOf(scene);
    const meta = await readMeta(join(voDir, `${scene.id}.json`));
    const hit = meta && meta.hash === hash && meta.written === scene.written && existsSync(join(voDir, meta.audio)) && !only.has(scene.id);
    plan.push({ scene, hash, cached: hit ? meta : null });
  }
  const toGenerate = plan.filter((p) => p.scene.silent == null && !p.cached).map((p) => p.scene);
  const paidChars = engine.paid ? toGenerate.reduce((n, s) => n + s.spoken.length, 0) : 0;
  if (paidChars > 0 && !o.yes) {
    const ids = toGenerate.map((s) => s.id);
    throw new PaidCallNotConfirmed(`${engine.id} would generate ${ids.length} scene(s) (${ids.join(", ")}), ${paidChars} characters; re-run with --yes to spend credits`, ids, paidChars);
  }

  await mkdir(voDir, { recursive: true });
  const voiced = scenes.filter((s) => s.silent == null);
  const neighbour = (s: Scene, step: number) => voiced[voiced.indexOf(s) + step]?.spoken;
  const live = toGenerate.length ? engine.make() : null;
  const warnings: string[] = [];
  const takes = new Map<string, { audio: string | null; duration: number; words: TimedWord[]; status: "cached" | "generated" | "silent"; confidence?: number }>();

  for (const { scene, hash, cached } of plan) {
    if (scene.silent != null) {
      takes.set(scene.id, { audio: null, duration: scene.silent, words: [], status: "silent" });
      continue;
    }
    if (cached) {
      takes.set(scene.id, { audio: `assets/vo/${cached.audio}`, duration: cached.duration, words: cached.words, status: "cached" });
      continue;
    }
    const metaFile = join(voDir, `${scene.id}.json`);
    await rm(metaFile, { force: true }); // a take is valid only once its meta is written after the audio
    const take = await live!.synthesize(
      { id: scene.id, written: scene.written, spoken: scene.spoken, prev: neighbour(scene, -1), next: neighbour(scene, 1) },
      join(voDir, scene.id),
      opts,
      lex,
    );
    const audio = basename(take.audioPath);
    const meta: TakeMeta = { hash, engine: engine.id, written: scene.written, audio, duration: take.duration, words: take.words };
    await writeAtomic(metaFile, JSON.stringify(meta, null, 2) + "\n");
    if (take.confidence < LOW_CONFIDENCE) {
      warnings.push(`${scene.id}: only ${Math.round(take.confidence * 100)}% of the words were recognized; listen to it, and add hard words to script/lexicon.yaml`);
    }
    takes.set(scene.id, { audio: `assets/vo/${audio}`, duration: take.duration, words: take.words, status: "generated", confidence: take.confidence });
  }

  const timeline = buildTimeline(scenes.map((s) => ({ id: s.id, ...takes.get(s.id)!, after: s.after })));
  const indexFile = join(dir, "index.html");
  const retime = retimePlan(timeline, clipsInHtml(existsSync(indexFile) ? await readFile(indexFile, "utf8") : ""));
  await writeAtomic(join(voDir, "timeline.json"), JSON.stringify(timeline, null, 2) + "\n");
  await writeAtomic(join(voDir, "captions.json"), JSON.stringify(timeline.words, null, 2) + "\n");
  await writeAtomic(join(voDir, "retime.plan.json"), JSON.stringify(retime, null, 2) + "\n");
  await writeAtomic(join(voDir, "audio.html"), `${audioTags(timeline)}\n${bgmTag(timeline)}\n`);

  return {
    engine: engine.id,
    scenes: timeline.scenes.map((s) => {
      const t = takes.get(s.id)!;
      return { id: s.id, status: t.status, words: s.words.length, start: s.start, end: s.end, ...(t.confidence !== undefined ? { confidence: t.confidence } : {}) };
    }),
    total: timeline.total,
    speechEnd: timeline.speechEnd,
    edits: retime.length,
    paidChars,
    warnings,
  };
}
