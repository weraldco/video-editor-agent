import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import YAML from "yaml";
import { videoDir } from "./paths.ts";

export const KINDS = ["demo", "marketing", "launch"] as const;
export const ASPECTS = ["16:9", "9:16", "1:1"] as const;
export const VOICE_ENGINES = ["kokoro", "elevenlabs"] as const;

export type Kind = (typeof KINDS)[number];
export type Aspect = (typeof ASPECTS)[number];
export type VoiceEngine = (typeof VOICE_ENGINES)[number];

export interface VoiceConfig {
  engine: VoiceEngine;
  id: string;
  model?: string;
  speed: number;
}

export interface DemoConfig {
  kind: Kind;
  aspect: Aspect;
  fps: 30 | 60;
  style: "clean";
  voice: VoiceConfig;
  captions: boolean;
  music: { file?: string };
  app: { url?: string; repo?: string };
}

export function voiceDefaults(engine: VoiceEngine): VoiceConfig {
  return engine === "elevenlabs"
    ? { engine, id: "JBFqnCBsd6RMkjVDRZzb", model: "eleven_v4", speed: 1 }
    : { engine, id: "af_heart", speed: 1 };
}

export function defaultsFor(kind: Kind, aspect: Aspect): DemoConfig {
  return {
    kind,
    aspect,
    fps: kind === "demo" ? 60 : 30,
    style: "clean",
    voice: voiceDefaults("kokoro"),
    captions: kind === "demo" || aspect === "9:16",
    music: {},
    app: {},
  };
}

export function dimsFor(aspect: Aspect): { w: number; h: number } {
  if (aspect === "9:16") return { w: 1080, h: 1920 };
  if (aspect === "1:1") return { w: 1080, h: 1080 };
  return { w: 1920, h: 1080 };
}

/** The `hyperframes init --resolution` preset for an aspect. */
export function resolutionPreset(aspect: Aspect): string {
  return aspect === "9:16" ? "portrait" : aspect === "1:1" ? "square" : "landscape";
}

function configPath(name: string): string {
  return join(videoDir(name), "demo.yaml");
}

export async function readConfig(name: string): Promise<DemoConfig> {
  const raw = YAML.parse(await readFile(configPath(name), "utf8")) as Partial<DemoConfig> | null;
  if (!raw || !KINDS.includes(raw.kind as Kind) || !ASPECTS.includes(raw.aspect as Aspect)) {
    throw new Error(`videos/${name}/demo.yaml is missing a valid kind or aspect`);
  }
  const base = defaultsFor(raw.kind as Kind, raw.aspect as Aspect);
  return { ...base, ...raw, voice: { ...base.voice, ...raw.voice }, music: { ...raw.music }, app: { ...raw.app } };
}

export async function writeConfig(name: string, cfg: DemoConfig): Promise<void> {
  await writeFile(configPath(name), YAML.stringify(cfg));
}
