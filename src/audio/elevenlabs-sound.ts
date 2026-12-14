// Opt-in paid music beds and sound effects from ElevenLabs. Calls ported from danilocasim/video-editor
// scripts/sound.mjs (MIT, © 2026 Danilo Casim Jr.). Never runs without a key, and never spends
// credits without --yes: both refusals happen before any network use or file write.
import { createWriteStream, existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { moveAtomic } from "../lib/atomic.ts";
import { hasElevenLabsKey } from "../lib/env.ts";
import { requireVideo } from "../lib/paths.ts";
import { PaidCallNotConfirmed } from "../voice/pipeline.ts";
import { importMusic, type MusicResult } from "./music.ts";

const MUSIC_MODEL = "music_v2_5";
const DEFAULT_MUSIC_SECONDS = 45;
const MAX_MUSIC_SECONDS = 120;

/** The slice of the SDK these calls use; tests inject a fake. */
export interface ElevenLabsSoundLike {
  music: {
    compose(req: { prompt: string; musicLengthMs: number; modelId: "music_v2_5"; forceInstrumental: boolean }): Promise<ReadableStream<Uint8Array>>;
  };
  textToSoundEffects: {
    convert(req: { text: string; durationSeconds?: number }): Promise<ReadableStream<Uint8Array>>;
  };
}

function clientFor(injected?: ElevenLabsSoundLike): () => ElevenLabsSoundLike {
  if (!injected && !hasElevenLabsKey()) throw new Error("ELEVENLABS_API_KEY is not set; add it to .env.local or export it");
  return () => injected ?? (new ElevenLabsClient({ apiKey: process.env.ELEVENLABS_API_KEY }) as unknown as ElevenLabsSoundLike);
}

async function save(stream: ReadableStream<Uint8Array>, out: string): Promise<void> {
  const work = await mkdtemp(join(tmpdir(), "demoreel-sound-"));
  try {
    const tmp = join(work, "sound.mp3");
    await pipeline(Readable.fromWeb(stream as unknown as WebReadableStream<Uint8Array>), createWriteStream(tmp));
    await moveAtomic(tmp, out);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** Music length when none is given: the voiced timeline + 3 s (capped at 120 s), else 45 s, as the reference does. */
async function musicSeconds(dir: string, seconds?: number): Promise<number> {
  if (seconds !== undefined) return seconds;
  const timeline = join(dir, "assets/vo/timeline.json");
  if (!existsSync(timeline)) return DEFAULT_MUSIC_SECONDS;
  const { total } = JSON.parse(await readFile(timeline, "utf8")) as { total: number };
  return Math.min(MAX_MUSIC_SECONDS, Math.ceil(total + 3));
}

export async function generateMusic(
  name: string,
  prompt: string,
  o: { seconds?: number; yes: boolean; client?: ElevenLabsSoundLike },
): Promise<MusicResult & { generated: string }> {
  const dir = requireVideo(name);
  const client = clientFor(o.client);
  const seconds = await musicSeconds(dir, o.seconds);
  if (!o.yes) throw new PaidCallNotConfirmed(`ElevenLabs music would compose ${seconds} s from "${prompt}"; re-run with --yes to spend credits`);

  const audioDir = join(dir, "assets/audio");
  await mkdir(audioDir, { recursive: true });
  const generated = join(audioDir, "bgm.generated.mp3");
  const stream = await client().music.compose({
    prompt,
    musicLengthMs: Math.round(seconds * 1000),
    modelId: MUSIC_MODEL,
    forceInstrumental: true, // a bed under narration never sings
  });
  await save(stream, generated);
  return { ...(await importMusic(name, generated, { seconds })), generated };
}

export async function generateSoundEffect(
  name: string,
  prompt: string,
  o: { seconds?: number; fileName?: string; yes: boolean; client?: ElevenLabsSoundLike },
): Promise<{ path: string }> {
  const dir = requireVideo(name);
  const fileName = o.fileName ?? "sfx";
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(fileName)) throw new Error(`--name must be lowercase words joined by hyphens, got "${fileName}"`);
  const client = clientFor(o.client);
  const length = o.seconds !== undefined ? `${o.seconds} s` : "an automatic length";
  if (!o.yes) throw new PaidCallNotConfirmed(`ElevenLabs would generate a sound effect of ${length} from "${prompt}"; re-run with --yes to spend credits`);

  const audioDir = join(dir, "assets/audio");
  await mkdir(audioDir, { recursive: true });
  const out = join(audioDir, `${fileName}.mp3`);
  await save(await client().textToSoundEffects.convert({ text: prompt, durationSeconds: o.seconds }), out);
  return { path: out };
}
