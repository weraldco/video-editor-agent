import { test } from "node:test";
import assert from "node:assert/strict";
import { snapOnsets } from "../src/voice/kokoro.ts";

const w = (id: number, text: string, start: number, end: number) => ({ id: `w${id}`, text, start, end });

test("a word near a detected onset starts at it, and the previous word ends there", () => {
  const out = snapOnsets([w(0, "Vercel.", 2.06, 2.64), w(1, "Plans", 2.7, 2.97)], [2.635]);
  assert.deepEqual(out, [w(0, "Vercel.", 2.06, 2.635), w(1, "Plans", 2.635, 2.97)]);
});

test("onsets further than 150 ms away change nothing", () => {
  const words = [w(0, "Ship", 0.04, 0.2), w(1, "faster", 0.36, 0.8)];
  assert.deepEqual(snapOnsets(words, [0.6]), words);
});

test("a snap never moves a word before the previous word's start", () => {
  const out = snapOnsets([w(0, "a", 1.0, 1.05), w(1, "b", 1.1, 1.3)], [0.97]);
  assert.ok(out[1].start >= out[0].start);
  assert.ok(out[0].end <= out[1].start);
});
