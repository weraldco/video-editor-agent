import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLexicon, speak } from "../src/lib/lexicon.ts";
import { numberToWords } from "../src/lib/numbers.ts";

test("parseLexicon reads whole-word mappings", () => {
  const lex = parseLexicon("SaaS: sass\nSupabase: soo-pa-base\n");
  assert.equal(lex.get("SaaS"), "sass");
  assert.equal(lex.size, 2);
});

test("parseLexicon rejects non-string values", () => assert.throws(() => parseLexicon("SaaS: [a, b]"), /SaaS/));

test("numberToWords", () => {
  assert.equal(numberToWords(0), "zero");
  assert.equal(numberToWords(49), "forty nine");
  assert.equal(numberToWords(1249), "one thousand two hundred forty nine");
  assert.equal(numberToWords(999_999_999), "nine hundred ninety nine million nine hundred ninety nine thousand nine hundred ninety nine");
  assert.equal(numberToWords(3.5), "three point five");
});

test("speak maps tokens", () => assert.deepEqual(speak("3× faster", new Map()).tokens[0], { written: "3×", spoken: ["three", "times"] }));

test("speak expands money, percent and multipliers into the spoken text", () => {
  assert.equal(speak("Only $49 today.", new Map()).spoken, "Only forty nine dollars today.");
  assert.equal(speak("$49.99", new Map()).spoken, "forty nine dollars and ninety nine cents");
  assert.equal(speak("Save 30%", new Map()).spoken, "Save thirty percent");
  assert.equal(speak("10x faster", new Map()).spoken, "ten times faster");
});

test("speak applies the lexicon case-sensitively, keeping punctuation", () => {
  const lex = parseLexicon("SaaS: sass");
  assert.equal(speak("For SaaS, fast.", lex).spoken, "For sass, fast.");
  assert.deepEqual(speak("saas", lex).tokens[0].spoken, ["saas"]);
});

test("punctuation-only tokens have no spoken form", () => assert.deepEqual(speak("a — b", new Map()).tokens[1], { written: "—", spoken: [] }));
test("hyphenated words speak as parts", () => assert.deepEqual(speak("real-time", new Map()).tokens[0].spoken, ["real", "time"]));
test("ordinals", () => assert.deepEqual(speak("21st", new Map()).tokens[0].spoken, ["twenty", "first"]));
