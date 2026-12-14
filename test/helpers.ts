import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "../src/cli.ts";
import { repoRoot } from "../src/lib/paths.ts";
import { run } from "../src/lib/run.ts";

export const slow = { skip: !process.env.DEMOREEL_SLOW && "set DEMOREEL_SLOW=1" };

/** Point DEMOREEL_HOME at a fresh temp workspace for the rest of the process. */
export function freshHome(): string {
  const home = mkdtempSync(join(tmpdir(), "dr-ws-"));
  process.env.DEMOREEL_HOME = home;
  return home;
}

/** Run the CLI and capture stdout/stderr. */
export async function cli(argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const log = console.log;
  const error = console.error;
  console.log = (...a: unknown[]) => void out.push(a.join(" "));
  console.error = (...a: unknown[]) => void err.push(a.join(" "));
  try {
    const code = await main(argv);
    return { code, out: out.join("\n"), err: err.join("\n") };
  } finally {
    console.log = log;
    console.error = error;
  }
}

/** Write a copy of a fixture flow with `app` pointed at a live URL; returns its path. */
export function flowFor(appUrl: string, fixture = "sample", edit: (yaml: string) => string = (y) => y): string {
  const yaml = readFileSync(join(repoRoot(), "fixtures/flows", `${fixture}.yaml`), "utf8").replace(/^app: .*$/m, `app: ${appUrl}`);
  const dir = mkdtempSync(join(tmpdir(), "dr-flow-"));
  const path = join(dir, `${fixture}.yaml`);
  writeFileSync(path, edit(yaml));
  return path;
}

export async function probe(file: string): Promise<{ width: number; height: number; avg_frame_rate: string; duration: number }> {
  const r = await run("ffprobe", [
    "-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=width,height,avg_frame_rate:format=duration", "-of", "json", file,
  ]);
  const j = JSON.parse(r.stdout);
  return { ...j.streams[0], duration: Number(j.format.duration) };
}

/** RGB of one pixel in every frame of a video from `start` seconds for `seconds`. */
export async function pixelSeries(file: string, x: number, y: number, start: number, seconds: number): Promise<Array<[number, number, number]>> {
  const out = join(mkdtempSync(join(tmpdir(), "dr-px-")), "px.raw");
  await run("ffmpeg", ["-v", "error", "-ss", String(start), "-t", String(seconds), "-i", file, "-vf", `format=rgb24,crop=1:1:${x}:${y}`, "-f", "rawvideo", out]);
  const b = readFileSync(out);
  const series: Array<[number, number, number]> = [];
  for (let i = 0; i + 2 < b.length; i += 3) series.push([b[i], b[i + 1], b[i + 2]]);
  return series;
}

/** RGB of one pixel of an image (or a video's first frame). */
export async function pixel(file: string, x: number, y: number): Promise<[number, number, number]> {
  const out = join(mkdtempSync(join(tmpdir(), "dr-px-")), "px.raw");
  await run("ffmpeg", ["-v", "error", "-i", file, "-frames:v", "1", "-vf", `format=rgb24,crop=1:1:${x}:${y}`, "-f", "rawvideo", out]);
  const b = readFileSync(out);
  return [b[0], b[1], b[2]];
}
