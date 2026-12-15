import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { repoRoot } from "./paths.ts";

export const HYPERFRAMES_VERSION = "0.10.43";

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface RunOptions {
  cwd?: string;
  env?: Record<string, string>;
  inherit?: boolean;
}

/** Run a program with an argument array (never a shell string). */
export function run(cmd: string, args: string[], opts: RunOptions = {}): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd: opts.cwd,
      env: { ...process.env, ...opts.env },
      stdio: opts.inherit ? "inherit" : ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (d) => (stdout += d));
    child.stderr?.on("data", (d) => (stderr += d));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

export function hyperframesBin(): string {
  return join(repoRoot(), "node_modules", ".bin", "hyperframes");
}

export function kokoroPython(): string {
  return process.env.HYPERFRAMES_PYTHON || join(homedir(), ".demoreel", "kokoro-venv", "bin", "python");
}

/** The pinned local CLI: no telemetry, update polling, auto-upgrades or skill installs. */
export function hf(args: string[], opts: { cwd?: string; inherit?: boolean } = {}): Promise<RunResult> {
  return run(hyperframesBin(), args, {
    cwd: opts.cwd,
    inherit: opts.inherit,
    env: {
      HYPERFRAMES_NO_TELEMETRY: "1",
      HYPERFRAMES_NO_UPDATE_CHECK: "1",
      HYPERFRAMES_NO_AUTO_INSTALL: "1",
      HYPERFRAMES_SKIP_SKILLS: "1",
      HYPERFRAMES_PYTHON: kokoroPython(),
    },
  });
}

export async function ffprobeJson(file: string): Promise<any> {
  const r = await run("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file]);
  if (r.code !== 0) throw new Error(`ffprobe failed for ${file}: ${r.stderr.trim()}`);
  return JSON.parse(r.stdout);
}

export async function durationOf(file: string): Promise<number> {
  const info = await ffprobeJson(file);
  return Math.round(Number(info.format.duration) * 1000) / 1000;
}
