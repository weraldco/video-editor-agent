import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** The repository that holds the CLI, kit and skills. */
export function repoRoot(): string {
  return REPO_ROOT;
}

/** Where videos/ and library/ live: $DEMOREEL_HOME, else the repository root. */
export function workspaceRoot(): string {
  return process.env.DEMOREEL_HOME || REPO_ROOT;
}

export function assertVideoName(name: string): string {
  if (typeof name !== "string" || !NAME.test(name)) {
    throw new Error(`Invalid video name "${name}": use lowercase letters, digits and single hyphens, e.g. launch-week`);
  }
  return name;
}

export function videoDir(name: string): string {
  return join(workspaceRoot(), "videos", assertVideoName(name));
}

export function requireVideo(name: string): string {
  const dir = videoDir(name);
  if (!existsSync(join(dir, "index.html"))) {
    throw new Error(`No video project videos/${name}/ (missing index.html). Create it with: demoreel new ${name} --kind demo`);
  }
  return dir;
}

export function libraryDir(...parts: string[]): string {
  return join(workspaceRoot(), "library", ...parts);
}
