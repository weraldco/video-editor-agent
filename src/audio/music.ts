// Turn any audio file into the video's music bed: looped or trimmed to length, normalized to
// −16 LUFS, faded out over the last 1.5 s, then beat-analysed for cuts that land on the beat.
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { moveAtomic, writeAtomic } from "../lib/atomic.ts";
import { requireVideo } from "../lib/paths.ts";
import { durationOf, hf, run } from "../lib/run.ts";

const FADE_OUT = 1.5;
const TAIL = 3; // seconds past the film's end, so the fade never runs dry

export interface MusicResult {
  path: string;
  duration: number;
  beats?: { file: string; count: number; bpm: number | null };
}

/** The bed length: explicit seconds, else the voiced timeline + 3 s, else the source's own length. */
export async function bedSeconds(dir: string, source: string | null, seconds?: number): Promise<number> {
  if (seconds !== undefined) return seconds;
  const timeline = join(dir, "assets/vo/timeline.json");
  if (existsSync(timeline)) {
    const { total } = JSON.parse(await readFile(timeline, "utf8")) as { total: number };
    if (Number.isFinite(total) && total > 0) return Math.round((total + TAIL) * 1000) / 1000;
  }
  if (source) return durationOf(source);
  throw new Error("no length for the music: pass --seconds, or run `demoreel voice` first");
}

export async function importMusic(name: string, file: string, o: { seconds?: number } = {}): Promise<MusicResult> {
  const dir = requireVideo(name);
  const source = resolve(file);
  if (!existsSync(source)) throw new Error(`music file not found: ${file}`);
  const seconds = await bedSeconds(dir, source, o.seconds);
  if (!(seconds > 0)) throw new Error(`music length must be positive, got ${seconds}`);

  const audioDir = join(dir, "assets/audio");
  await mkdir(audioDir, { recursive: true });
  const work = await mkdtemp(join(tmpdir(), "demoreel-music-"));
  const out = join(audioDir, "bgm.mp3");
  try {
    const tmp = join(work, "bgm.mp3");
    const fade = Math.min(FADE_OUT, seconds);
    const filters = [`loudnorm=I=-16:TP=-1.5:LRA=11`, `afade=t=out:st=${(seconds - fade).toFixed(3)}:d=${fade.toFixed(3)}`].join(",");
    const r = await run("ffmpeg", [
      "-y", "-v", "error",
      "-stream_loop", "-1", "-i", source,
      "-t", seconds.toFixed(3),
      "-af", filters,
      "-ar", "44100", "-ac", "2", "-c:a", "libmp3lame", "-b:a", "192k",
      tmp,
    ]);
    if (r.code !== 0) throw new Error(`music import failed: ${r.stderr.trim().split("\n").pop()}`);
    await moveAtomic(tmp, out);
  } finally {
    await rm(work, { recursive: true, force: true });
  }

  const result: MusicResult = { path: out, duration: await durationOf(out) };
  // Project-mode `beats` only sees a music track already placed in index.html; analyse the file itself.
  const beats = await hf(["beats", out, "--json"]);
  if (beats.code === 0) {
    try {
      const parsed = JSON.parse(beats.stdout) as { count: number; bpm: number | null; beatTimes?: number[] };
      const beatsFile = join(audioDir, "bgm.beats.json");
      await writeAtomic(beatsFile, JSON.stringify(parsed, null, 2) + "\n");
      result.beats = { file: beatsFile, count: parsed.count, bpm: parsed.bpm };
    } catch {
      // beat data is a nicety for cut timing; a bed without it is still a bed
    }
  }
  return result;
}
