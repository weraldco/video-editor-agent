import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { speak } from "../src/lib/lexicon.ts";
import { KokoroEngine } from "../src/voice/kokoro.ts";
import { slow } from "./helpers.ts";

test("kokoro scene has aligned words", slow, async () => {
  const written = "Plans start at $49 a month.";
  const out = join(mkdtempSync(join(tmpdir(), "dr-kokoro-")), "01-price");
  const take = await new KokoroEngine().synthesize(
    { id: "01-price", written, spoken: speak(written, new Map()).spoken },
    out,
    { voice: "af_heart", speed: 1 },
    new Map(),
  );
  assert.ok(take.confidence >= 0.9, `confidence ${take.confidence}`);
  assert.deepEqual(take.words.map((w) => w.text), ["Plans", "start", "at", "$49", "a", "month."]);
  assert.ok(take.words.at(-1)!.end <= take.duration, `${take.words.at(-1)!.end} > ${take.duration}`);
  assert.equal(take.audioPath, `${out}.wav`);
});
