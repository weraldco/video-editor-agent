import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { type Command, oneOf, parse } from "../lib/args.ts";
import { VOICE_ENGINES } from "../lib/config.ts";
import { hasElevenLabsKey } from "../lib/env.ts";
import { emit } from "../lib/output.ts";
import { libraryDir } from "../lib/paths.ts";
import { hf } from "../lib/run.ts";

const SAMPLE_TEXT = "This is how your demo will sound.";

interface VoiceRow {
  id: string;
  name: string;
  details: string;
  sample?: string;
}

async function kokoroVoices(search: string | undefined, samples: boolean): Promise<VoiceRow[]> {
  const r = await hf(["tts", "--list", "--json"]);
  if (r.code !== 0) throw new Error(`hyperframes tts --list failed: ${(r.stderr || r.stdout).trim().split("\n").pop()}`);
  const all = JSON.parse(r.stdout) as Array<{ id: string; label: string; language: string; gender: string }>;
  const q = search?.toLowerCase();
  const rows = all
    .filter((v) => /^[ab]/.test(v.id)) // a = American English, b = British English
    .filter((v) => !q || `${v.id} ${v.label} ${v.gender} ${v.language}`.toLowerCase().includes(q))
    .map((v) => ({ id: v.id, name: v.label, details: `${v.language}, ${v.gender}` }) as VoiceRow);
  if (!samples) return rows;

  const outDir = libraryDir("voices");
  await mkdir(outDir, { recursive: true });
  const work = await mkdtemp(join(tmpdir(), "demoreel-voices-"));
  try {
    const textFile = join(work, "sample.txt");
    await writeFile(textFile, SAMPLE_TEXT);
    for (const row of rows) {
      const out = join(outDir, `${row.id}.wav`);
      const t = await hf(["tts", "--text-file", textFile, "--voice", row.id, "-o", out, "--json"]);
      if (t.code !== 0) throw new Error(`sample for ${row.id} failed: ${(t.stderr || t.stdout).trim().split("\n").pop()}`);
      row.sample = out;
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  return rows;
}

// Ported from danilocasim/video-editor scripts/voices.mjs (MIT, © 2026 Danilo Casim Jr.). Listing
// voices is free; it still needs the account's key.
async function elevenLabsVoices(search: string | undefined): Promise<VoiceRow[]> {
  if (!hasElevenLabsKey()) throw new Error("ELEVENLABS_API_KEY is not set; add it to .env.local or export it");
  const client = new ElevenLabsClient({ apiKey: process.env.ELEVENLABS_API_KEY });
  const { voices } = await client.voices.search({ search, pageSize: 50 });
  return voices.map((v) => ({ id: v.voiceId, name: v.name ?? "", details: Object.values(v.labels ?? {}).join(", ") }));
}

export const voicesCommand: Command = {
  summary: "List voices: voices [--engine kokoro|elevenlabs] [--search q] [--samples] (samples go to library/voices/)",
  async run(args) {
    const { values, json } = parse(args, {
      engine: { type: "string" },
      search: { type: "string" },
      samples: { type: "boolean" },
    });
    const engine = oneOf(values.engine ?? "kokoro", VOICE_ENGINES, "--engine");
    const search = values.search as string | undefined;
    const rows = engine === "kokoro" ? await kokoroVoices(search, values.samples === true) : await elevenLabsVoices(search);
    const human = rows.length
      ? rows.map((v) => `${v.id.padEnd(22)} ${v.name.padEnd(24)} ${v.details}${v.sample ? `  → ${v.sample}` : ""}`).join("\n")
      : "No voices match.";
    emit(rows, human, json);
    return 0;
  },
};
