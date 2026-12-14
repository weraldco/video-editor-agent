// A small UI sound pack, synthesized with FFmpeg: no downloads, no licenses, identical on every run.
// Each sound is an `aevalsrc` expression whose parameters come only from (kind, variant); a second
// pass applies a fixed gain derived from the rendered peak so every file peaks safely under −1 dBTP.
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { moveAtomic } from "../lib/atomic.ts";
import { libraryDir } from "../lib/paths.ts";
import { run } from "../lib/run.ts";

export const SFX_KINDS = ["click", "tap", "soft-pop", "whoosh", "swoosh-up", "type-tick", "success"] as const;
export type SfxKind = (typeof SFX_KINDS)[number];
export const SFX_VARIANTS = 3;

const RATE = 48000;
const TARGET_PEAK_DB = -3; // sample peak
const TARGET_TRUE_PEAK_DB = -1.5; // inter-sample peak, with margin under the −1 dBTP ceiling

interface Voice {
  seconds: number;
  /** aevalsrc expression in t (seconds) and n (sample index); random(1) is seeded per variant. */
  expr: string;
  /** FFmpeg filters applied after synthesis (before the end fade). */
  filters: string[];
}

const noise = "(2*random(1)-1)";

function voiceFor(kind: SfxKind, v: number): Voice {
  switch (kind) {
    case "click": {
      const f = 2400 + 350 * v;
      return { seconds: 0.05 + 0.01 * v, expr: `(0.6*sin(2*PI*${f}*t)+0.4*${noise})*exp(-t*110)`, filters: ["highpass=f=900"] };
    }
    case "tap": {
      const f = 520 + 90 * v;
      return { seconds: 0.08 + 0.01 * v, expr: `sin(2*PI*(${f}*t-150*t*t))*(1-exp(-t*900))*exp(-t*50)`, filters: [] };
    }
    case "type-tick":
      return { seconds: 0.03 + 0.008 * v, expr: `${noise}*exp(-t*160)`, filters: [`highpass=f=${2500 + 600 * v}`] };
    case "soft-pop": {
      const f = 700 + 120 * v;
      return { seconds: 0.14 + 0.03 * v, expr: `sin(2*PI*(${f}*t-1200*t*t))*(1-exp(-t*400))*exp(-t*20)`, filters: [] };
    }
    case "whoosh": {
      const d = 0.5 + 0.12 * v;
      return { seconds: d, expr: `${noise}*pow(sin(PI*t/${d}),2)`, filters: [`bandpass=f=${900 + 300 * v}:width_type=o:w=1.5`] };
    }
    case "swoosh-up": {
      const d = 0.45 + 0.12 * v;
      return {
        seconds: d,
        expr: `(0.8*${noise}+0.3*sin(2*PI*(${200 + 40 * v}*t+${700 + 100 * v}*t*t)))*pow(t/${d},2)*(1-exp(-(${d}-t)*60))`,
        filters: ["highpass=f=400"],
      };
    }
    case "success": {
      const r = 2 ** ([0, 2, 5][v] / 12);
      const notes = [523.25, 659.25, 783.99].map((f, i) => {
        const a = 0.1 * i;
        const hz = (f * r).toFixed(2);
        return `gte(t,${a})*(sin(2*PI*${hz}*(t-${a}))+0.15*sin(4*PI*${hz}*(t-${a})))*(1-exp(-(t-${a})*300))*exp(-(t-${a})*5)`;
      });
      return { seconds: 0.7 + 0.2 * v, expr: notes.join("+"), filters: [] };
    }
  }
}

function synthSource(kind: SfxKind, variant: number): { seconds: number; filter: string } {
  const voice = voiceFor(kind, variant);
  const seed = 1 + SFX_KINDS.indexOf(kind) * 97 + variant * 13;
  const expr = `if(eq(n,0),st(1,${seed}),0);${voice.expr}`;
  const fade = `afade=t=out:st=${(voice.seconds - 0.01).toFixed(3)}:d=0.01`;
  const graph = [`aevalsrc=exprs='${expr}':s=${RATE}:d=${voice.seconds.toFixed(3)}:c=mono`, ...voice.filters, fade].join(",");
  return { seconds: voice.seconds, filter: graph };
}

/** FFmpeg arguments that write the raw (unlevelled) sound: 48 kHz mono 32-bit float WAV. */
export function sfxArgs(kind: SfxKind, variant: number, out: string): string[] {
  const { filter } = synthSource(kind, variant);
  return ["-y", "-v", "error", "-f", "lavfi", "-i", filter, "-ar", String(RATE), "-ac", "1", "-c:a", "pcm_f32le", "-fflags", "+bitexact", "-flags:a", "+bitexact", "-map_metadata", "-1", out];
}

/** Sample peak and true peak (4× oversampled), both in dB. */
async function peaks(file: string): Promise<{ sample: number; truePeak: number }> {
  const r = await run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", "ebur128=peak=true,volumedetect", "-f", "null", "-"]);
  const sample = r.stderr.match(/max_volume: (-?[\d.]+) dB/);
  const truePeak = r.stderr.match(/True peak:\s*\n\s*Peak:\s*(-?[\d.]+)/);
  if (!sample || !truePeak) throw new Error(`could not measure the peak of ${file}`);
  return { sample: Number(sample[1]), truePeak: Number(truePeak[1]) };
}

async function renderOne(kind: SfxKind, variant: number, out: string, work: string): Promise<void> {
  const raw = join(work, `${kind}-${variant}.raw.wav`);
  const synth = await run("ffmpeg", sfxArgs(kind, variant, raw));
  if (synth.code !== 0) throw new Error(`sfx ${kind}-${variant}: ${synth.stderr.trim()}`);
  const p = await peaks(raw);
  const gain = Math.min(TARGET_PEAK_DB - p.sample, TARGET_TRUE_PEAK_DB - p.truePeak).toFixed(2);
  const tmp = join(work, `${kind}-${variant}.wav`);
  const level = await run("ffmpeg", ["-y", "-v", "error", "-i", raw, "-af", `volume=${gain}dB`, "-ar", String(RATE), "-ac", "1", "-c:a", "pcm_s16le", "-fflags", "+bitexact", "-flags:a", "+bitexact", "-map_metadata", "-1", tmp]);
  if (level.code !== 0) throw new Error(`sfx ${kind}-${variant}: ${level.stderr.trim()}`);
  await moveAtomic(tmp, out);
}

/** Write `<kind>-<n>.wav` (n = 1…3) for every kind into `dir`; existing files are kept unless `regen`. */
export async function generateSfx(dir: string = libraryDir("sfx"), regen = false): Promise<string[]> {
  await mkdir(dir, { recursive: true });
  const work = await mkdtemp(join(tmpdir(), "demoreel-sfx-"));
  const files: string[] = [];
  try {
    for (const kind of SFX_KINDS) {
      for (let v = 0; v < SFX_VARIANTS; v++) {
        const out = join(dir, `${kind}-${v + 1}.wav`);
        if (regen || !existsSync(out)) await renderOne(kind, v, out, work);
        files.push(out);
      }
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  return files;
}
