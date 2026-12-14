import type { Take } from "../lib/types.ts";

export interface VoiceOptions {
  voice: string;
  model?: string;
  speed: number;
}

/** One scene's narration: `written` is the script (captions), `spoken` what the voice says. */
export interface SceneText {
  id: string;
  written: string;
  spoken: string;
  prev?: string;
  next?: string;
}

export type VoiceTake = Take & { confidence: number };

export interface VoiceEngine {
  readonly id: "kokoro" | "elevenlabs";
  readonly paid: boolean;
  /** Everything besides the spoken text that changes the audio; part of the cache key. */
  cacheKeyParts(o: VoiceOptions): unknown[];
  /** Write `<outBase>.<ext>` and return its duration and written-word timings. */
  synthesize(s: SceneText, outBase: string, o: VoiceOptions, lex: Map<string, string>): Promise<VoiceTake>;
}
