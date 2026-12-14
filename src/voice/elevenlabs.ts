// Opt-in paid voice. The key comes only from the environment (.env.local or an exported variable);
// it is never logged. The pipeline refuses to call this engine without --yes.
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { alignWords } from "../lib/align.ts";
import { writeAtomic } from "../lib/atomic.ts";
import { hasElevenLabsKey } from "../lib/env.ts";
import { durationOf } from "../lib/run.ts";
import { type CharacterAlignment, wordsFromAlignment } from "../lib/words.ts";
import type { SceneText, VoiceEngine, VoiceOptions, VoiceTake } from "./engine.ts";

export const DEFAULT_ELEVENLABS_MODEL = "eleven_v4";

/** The slice of the SDK this engine uses; tests inject a fake. */
export interface ElevenLabsLike {
  textToSpeech: {
    convertWithTimestamps(
      voiceId: string,
      body: { text: string; modelId?: string; outputFormat?: "mp3_44100_128"; previousText?: string; nextText?: string; voiceSettings?: { speed?: number } },
    ): Promise<{ audioBase64: string; alignment?: CharacterAlignment; normalizedAlignment?: CharacterAlignment }>;
  };
}

export function elevenLabsKeyParts(o: VoiceOptions): unknown[] {
  return [o.voice, o.model ?? DEFAULT_ELEVENLABS_MODEL, o.speed];
}

export class ElevenLabsEngine implements VoiceEngine {
  readonly id = "elevenlabs" as const;
  readonly paid = true;
  private readonly client: ElevenLabsLike;

  constructor(client?: ElevenLabsLike) {
    if (!client && !hasElevenLabsKey()) throw new Error("ELEVENLABS_API_KEY is not set; add it to .env.local or export it");
    this.client = client ?? (new ElevenLabsClient({ apiKey: process.env.ELEVENLABS_API_KEY }) as unknown as ElevenLabsLike);
  }

  cacheKeyParts(o: VoiceOptions): unknown[] {
    return elevenLabsKeyParts(o);
  }

  async synthesize(s: SceneText, outBase: string, o: VoiceOptions, lex: Map<string, string>): Promise<VoiceTake> {
    const result = await this.client.textToSpeech.convertWithTimestamps(o.voice, {
      text: s.spoken,
      modelId: o.model ?? DEFAULT_ELEVENLABS_MODEL,
      outputFormat: "mp3_44100_128",
      previousText: s.prev, // stitching keeps tone continuous across separate takes
      nextText: s.next,
      ...(o.speed !== 1 ? { voiceSettings: { speed: o.speed } } : {}),
    });
    const audioPath = `${outBase}.mp3`;
    await writeAtomic(audioPath, Buffer.from(result.audioBase64, "base64"));

    const alignment = result.alignment ?? result.normalizedAlignment;
    if (!alignment) throw new Error(`scene ${s.id}: ElevenLabs returned no timing data`);
    const { words, confidence } = alignWords(s.written, wordsFromAlignment(alignment), lex);
    const duration = await durationOf(audioPath).catch(() => words.at(-1)?.end ?? 0);
    return { audioPath, duration, words, confidence };
  }
}
