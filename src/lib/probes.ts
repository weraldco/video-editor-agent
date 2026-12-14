import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { hasElevenLabsKey } from "./env.ts";
import { HYPERFRAMES_VERSION, hf, kokoroPython, run } from "./run.ts";

export interface ProbeResult {
  ok: boolean;
  version?: string;
  detail?: string;
}

export interface FixStep {
  cmd: string;
  args: string[];
  env?: Record<string, string>;
}

export interface Check {
  id: string;
  required: boolean;
  phase: 1 | 2 | 3;
  fix?: { describe: string; steps: FixStep[] };
}

/** The Kokoro venv that HYPERFRAMES_PYTHON points into (S2 PROVISION). */
export function kokoroVenv(): string {
  return dirname(dirname(kokoroPython()));
}

export const CHECKS: Check[] = [
  { id: "node", required: true, phase: 1 },
  { id: "ffmpeg", required: true, phase: 1, fix: { describe: "FFmpeg via Homebrew", steps: [{ cmd: "brew", args: ["install", "ffmpeg"] }] } },
  { id: "ffprobe", required: true, phase: 1 },
  { id: "hyperframes", required: true, phase: 1 },
  {
    id: "chromium",
    required: true,
    phase: 1,
    fix: { describe: "Playwright Chromium (~250 MB)", steps: [{ cmd: "npx", args: ["playwright", "install", "chromium"] }] },
  },
  {
    id: "kokoro",
    required: true,
    phase: 1,
    fix: {
      describe: "Kokoro voice runtime (Python 3.12 venv with kokoro-onnx, via uv)",
      steps: [
        { cmd: "uv", args: ["venv", "--python", "3.12", kokoroVenv()] },
        { cmd: "uv", args: ["pip", "install", "kokoro-onnx", "soundfile"], env: { VIRTUAL_ENV: kokoroVenv() } },
      ],
    },
  },
  {
    id: "asr",
    required: true,
    phase: 1,
    fix: { describe: "Parakeet speech model (~640 MB)", steps: [{ cmd: "hyperframes", args: ["models", "install", "parakeet"] }] },
  },
  { id: "elevenlabs-key", required: false, phase: 1 },
  { id: "simctl", required: false, phase: 2 },
  { id: "adb", required: false, phase: 2 },
  { id: "maestro", required: false, phase: 2 },
  { id: "blender", required: false, phase: 3 },
];

export interface DoctorRow {
  id: string;
  required: boolean;
  ok: boolean;
  version?: string;
  detail?: string;
}

/** Pure: the report for a set of probe results. A check with no result fails. */
export function evaluate(results: Record<string, ProbeResult>): { ok: boolean; rows: DoctorRow[] } {
  const rows = CHECKS.map((c) => {
    const r = results[c.id] ?? { ok: false, detail: "not probed" };
    return { id: c.id, required: c.required, ok: r.ok, version: r.version, detail: r.detail };
  });
  return { ok: rows.every((r) => r.ok || !r.required), rows };
}

async function tryRun(cmd: string, args: string[]): Promise<{ code: number; out: string }> {
  try {
    const r = await run(cmd, args);
    return { code: r.code, out: `${r.stdout}\n${r.stderr}` };
  } catch {
    return { code: 127, out: "" }; // not installed
  }
}

function firstMatch(text: string, re: RegExp): string | undefined {
  return re.exec(text)?.[1];
}

async function probeTool(cmd: string, args: string[], versionRe: RegExp): Promise<ProbeResult> {
  const r = await tryRun(cmd, args);
  return r.code === 0 ? { ok: true, version: firstMatch(r.out, versionRe) } : { ok: false, detail: `${cmd} not found` };
}

export async function probeNode(): Promise<ProbeResult> {
  const [major, minor] = process.versions.node.split(".").map(Number);
  const ok = major > 24 || (major === 24 && minor >= 18);
  return { ok, version: process.versions.node, detail: ok ? undefined : "needs Node >= 24.18" };
}

export async function probeHyperframes(): Promise<ProbeResult> {
  try {
    const r = await hf(["--version"]);
    const version = r.stdout.trim().split("\n").pop();
    if (r.code !== 0) return { ok: false, detail: "run npm install" };
    return version === HYPERFRAMES_VERSION
      ? { ok: true, version }
      : { ok: false, version, detail: `expected ${HYPERFRAMES_VERSION}; run npm install` };
  } catch {
    return { ok: false, detail: "not installed; run npm install" };
  }
}

export async function probeChromium(): Promise<ProbeResult> {
  try {
    const { chromium } = await import("playwright");
    const path = chromium.executablePath();
    return existsSync(path) ? { ok: true, version: firstMatch(path, /chromium-(\d+)/) } : { ok: false, detail: "browser not downloaded" };
  } catch {
    return { ok: false, detail: "playwright not installed; run npm install" };
  }
}

interface ModelEntry {
  engine: string;
  model: string;
  installed: boolean;
}

async function listModels(): Promise<ModelEntry[]> {
  try {
    const r = await hf(["models", "list", "--json"]);
    return r.code === 0 ? (JSON.parse(r.stdout).models ?? []) : [];
  } catch {
    return [];
  }
}

export async function probeKokoro(models?: ModelEntry[]): Promise<ProbeResult> {
  const python = kokoroPython();
  if (!existsSync(python)) return { ok: false, detail: `no Python at ${python}` };
  const r = await tryRun(python, ["-c", "import kokoro_onnx, soundfile"]);
  if (r.code !== 0) return { ok: false, detail: "kokoro-onnx not importable" };
  const model = (models ?? (await listModels())).find((m) => m.engine === "kokoro");
  return { ok: true, version: model?.model, detail: model?.installed ? undefined : "model downloads on first use" };
}

export async function probeAsr(models?: ModelEntry[]): Promise<ProbeResult> {
  const list = models ?? (await listModels());
  const installed = list.filter((m) => (m.engine === "whisper" || m.engine === "parakeet") && m.installed);
  return installed.length
    ? { ok: true, detail: installed.map((m) => `${m.engine} ${m.model}`).join(", ") }
    : { ok: false, detail: "no whisper or parakeet model" };
}

/** Reports only presence. The key's value never enters the result. */
export async function probeElevenLabsKey(): Promise<ProbeResult> {
  const present = hasElevenLabsKey();
  return { ok: present, detail: present ? "present" : "absent" };
}

export async function probeAll(): Promise<Record<string, ProbeResult>> {
  const models = await listModels();
  const probes: Array<[string, Promise<ProbeResult>]> = [
    ["node", probeNode()],
    ["ffmpeg", probeTool("ffmpeg", ["-version"], /ffmpeg version (\S+)/)],
    ["ffprobe", probeTool("ffprobe", ["-version"], /ffprobe version (\S+)/)],
    ["hyperframes", probeHyperframes()],
    ["chromium", probeChromium()],
    ["kokoro", probeKokoro(models)],
    ["asr", probeAsr(models)],
    ["elevenlabs-key", probeElevenLabsKey()],
    ["simctl", probeTool("xcrun", ["simctl", "help"], /^$/)],
    ["adb", probeTool("adb", ["version"], /version (\S+)/)],
    ["maestro", probeTool("maestro", ["--version"], /(\d+\.\d+\.\d+)/)],
    ["blender", probeTool("blender", ["--version"], /Blender (\S+)/)],
  ];
  return Object.fromEntries(await Promise.all(probes.map(async ([id, p]) => [id, await p] as const)));
}
