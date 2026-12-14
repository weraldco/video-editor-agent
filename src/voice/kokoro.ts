// Local voice: Kokoro-82M via `hyperframes tts`, timed by `hyperframes transcribe` (whisper by
// default, per docs/spikes/S2-voice.md), aligned back to the written script, onsets snapped to
// detected speech starts.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { alignWords } from "../lib/align.ts";
import { moveAtomic } from "../lib/atomic.ts";
import { durationOf, hf, run } from "../lib/run.ts";
import type { TimedWord } from "../lib/types.ts";
import type { SceneText, VoiceEngine, VoiceOptions, VoiceTake } from "./engine.ts";

const MIN_CONFIDENCE = 0.6;
const SNAP_WINDOW = 0.15;

export function asrEngine(): string {
  return process.env.DEMOREEL_ASR_ENGINE || "whisper";
}

export function kokoroKeyParts(o: VoiceOptions): unknown[] {
  return [o.voice, o.speed, asrEngine()];
}

/** Speech onsets: the `silence_end` times FFmpeg's silencedetect reports. */
export async function speechOnsets(audio: string): Promise<number[]> {
  const r = await run("ffmpeg", ["-hide_banner", "-nostats", "-i", audio, "-af", "silencedetect=noise=-38dB:d=0.12", "-f", "null", "-"]);
  return [...r.stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
}

/**
 * Each detected onset moves the one word whose start is nearest to it, if within 150 ms, onto it;
 * the previous word then ends no later than that. Words stay in order and never overlap.
 */
export function snapOnsets(words: TimedWord[], onsets: number[]): TimedWord[] {
  const out = words.map((w) => ({ ...w }));
  for (const onset of onsets) {
    let best = -1;
    for (let i = 0; i < out.length; i++) {
      if (Math.abs(out[i].start - onset) <= SNAP_WINDOW && (best < 0 || Math.abs(out[i].start - onset) < Math.abs(out[best].start - onset))) best = i;
    }
    if (best < 0) continue;
    const t = Math.round(onset * 1000) / 1000;
    if ((best > 0 && t <= out[best - 1].start) || t >= out[best].end) continue;
    out[best].start = t;
    if (best > 0 && out[best - 1].end > t) out[best - 1].end = t;
  }
  return out;
}

function lastLine(r: { stdout: string; stderr: string }): string {
  return (r.stderr || r.stdout).trim().split("\n").pop() ?? "";
}

export class KokoroEngine implements VoiceEngine {
  readonly id = "kokoro" as const;
  readonly paid = false;

  cacheKeyParts(o: VoiceOptions): unknown[] {
    return kokoroKeyParts(o);
  }

  async synthesize(s: SceneText, outBase: string, o: VoiceOptions, lex: Map<string, string>): Promise<VoiceTake> {
    const work = await mkdtemp(join(tmpdir(), "demoreel-tts-"));
    try {
      const textFile = join(work, "text.txt");
      await writeFile(textFile, s.spoken);
      const partial = join(work, "take.wav");
      const tts = await hf(["tts", "--text-file", textFile, "--voice", o.voice, "--speed", String(o.speed), "-o", partial, "--json"]);
      if (tts.code !== 0) throw new Error(`scene ${s.id}: Kokoro failed: ${lastLine(tts)}`);

      const asr = await hf(["transcribe", partial, "--engine", asrEngine(), "--language", "en", "--json", "--dir", work]);
      if (asr.code !== 0) throw new Error(`scene ${s.id}: transcribe failed: ${lastLine(asr)}`);
      const transcriptPath = JSON.parse(asr.stdout).transcriptPath ?? join(work, "transcript.json");
      const recognized = JSON.parse(await readFile(transcriptPath, "utf8")) as TimedWord[];

      const { words, confidence } = alignWords(s.written, recognized, lex);
      if (confidence < MIN_CONFIDENCE) {
        throw new Error(`scene ${s.id}: the take matched only ${Math.round(confidence * 100)}% of the script; check script/${s.id}.txt and script/lexicon.yaml`);
      }
      const snapped = snapOnsets(words, await speechOnsets(partial));
      const duration = await durationOf(partial);
      const audioPath = `${outBase}.wav`;
      await moveAtomic(partial, audioPath);
      return { audioPath, duration, words: snapped, confidence };
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  }
}
