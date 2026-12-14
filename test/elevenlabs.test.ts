import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { repoRoot } from "../src/lib/paths.ts";
import { ElevenLabsEngine, type ElevenLabsLike } from "../src/voice/elevenlabs.ts";

const fixture = JSON.parse(readFileSync(join(repoRoot(), "test/fixtures/elevenlabs-response.json"), "utf8"));

test("missing key throws before any request", () => {
  const prev = process.env.ELEVENLABS_API_KEY;
  delete process.env.ELEVENLABS_API_KEY;
  try {
    assert.throws(() => new ElevenLabsEngine(), /ELEVENLABS_API_KEY is not set/);
  } finally {
    if (prev !== undefined) process.env.ELEVENLABS_API_KEY = prev;
  }
});

test("fixture response maps to written words", async () => {
  const requests: Array<{ voice: string; body: Record<string, unknown> }> = [];
  const client: ElevenLabsLike = {
    textToSpeech: {
      convertWithTimestamps: async (voice, body) => {
        requests.push({ voice, body: body as Record<string, unknown> });
        return fixture;
      },
    },
  };
  const out = join(mkdtempSync(join(tmpdir(), "dr-el-")), "01-a");
  const take = await new ElevenLabsEngine(client).synthesize(
    { id: "01-a", written: "Only $49 today.", spoken: "Only forty nine dollars today.", prev: "Before.", next: "After." },
    out,
    { voice: "JBFqnCBsd6RMkjVDRZzb", model: "eleven_v4", speed: 1 },
    new Map(),
  );
  assert.deepEqual(take.words.map((w) => w.text), ["Only", "$49", "today."]);
  assert.deepEqual(take.words[1], { id: "w1", text: "$49", start: 0.25, end: 1.15 });
  assert.equal(take.confidence, 1);
  assert.equal(take.audioPath, `${out}.mp3`);
  assert.deepEqual(requests[0], {
    voice: "JBFqnCBsd6RMkjVDRZzb",
    body: { text: "Only forty nine dollars today.", modelId: "eleven_v4", outputFormat: "mp3_44100_128", previousText: "Before.", nextText: "After." },
  });
});

test("ElevenLabs engine is marked paid", () => {
  const client: ElevenLabsLike = { textToSpeech: { convertWithTimestamps: async () => fixture } };
  assert.equal(new ElevenLabsEngine(client).paid, true);
});
