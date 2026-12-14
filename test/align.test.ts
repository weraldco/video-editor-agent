import { test } from "node:test";
import assert from "node:assert/strict";
import { alignWords } from "../src/lib/align.ts";
import { parseLexicon } from "../src/lib/lexicon.ts";
import type { TimedWord } from "../src/lib/types.ts";

const R = (s: string): TimedWord[] => s.split(" ").map((text, i) => ({ text, start: i * 0.5, end: i * 0.5 + 0.4 }));

test("exact match keeps written spelling", () => {
  const { words, confidence } = alignWords("Hello, World!", R("hello world"));
  assert.deepEqual(words.map((w) => w.text), ["Hello,", "World!"]);
  assert.equal(confidence, 1);
});

test("number spans", () =>
  assert.deepEqual(alignWords("Only $49 today", R("only forty nine dollars today")).words[1], { id: "w1", text: "$49", start: 0.5, end: 1.9 }));

test("ASR digits match written numbers", () => {
  const { words, confidence } = alignWords("Only $49 today", R("only $49 today"));
  assert.equal(confidence, 1);
  assert.deepEqual(words[1], { id: "w1", text: "$49", start: 0.5, end: 0.9 });
});

test("lexicon spans", () => assert.equal(alignWords("SaaS teams", R("sass teams"), parseLexicon("SaaS: sass")).confidence, 1));

test("missing ASR word is interpolated", () => {
  const { words, confidence } = alignWords("ship it fast", [
    { text: "ship", start: 0, end: 0.3 },
    { text: "fast", start: 0.8, end: 1.1 },
  ]);
  assert.ok(words[1].start >= 0.3 && words[1].end <= 0.8, JSON.stringify(words[1]));
  assert.ok(confidence < 1);
});

test("extra ASR words are ignored", () => assert.equal(alignWords("go now", R("uh go now")).words.length, 2));

test("curly quotes and em dashes", () => {
  const r = alignWords("“Launch” — now", R("launch now"));
  assert.equal(r.confidence, 1);
  assert.deepEqual(r.words.map((w) => w.text), ["“Launch” —", "now"]);
});

test("a leading punctuation-only token joins the next word", () =>
  assert.deepEqual(alignWords("— go", R("go")).words.map((w) => w.text), ["— go"]));

test("near-miss recognitions still match", () => assert.equal(alignWords("Supabase rocks", R("superbase rocks")).confidence, 1));

test("starts are monotonic", () => {
  const messy: TimedWord[] = [
    { text: "we", start: 0.0, end: 0.2 },
    { text: "uh", start: 0.25, end: 0.3 },
    { text: "ship", start: 0.9, end: 1.1 },
    { text: "daily", start: 0.5, end: 0.8 },
    { text: "now", start: 2.0, end: 2.2 },
  ];
  const { words } = alignWords("We ship daily, and it works now", messy);
  for (let i = 1; i < words.length; i++) assert.ok(words[i].start >= words[i - 1].start, `${words[i - 1].text} → ${words[i].text}`);
  for (const w of words) assert.ok(w.end >= w.start);
  assert.deepEqual(words.map((w) => w.id), words.map((_, i) => `w${i}`));
});

test("nothing recognized still yields ordered estimates", () => {
  const { words, confidence } = alignWords("one two three", []);
  assert.equal(confidence, 0);
  assert.equal(words.length, 3);
  assert.ok(words[2].start > words[0].start);
});
