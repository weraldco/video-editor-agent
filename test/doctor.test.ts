import { test } from "node:test";
import assert from "node:assert/strict";
import { CHECKS, evaluate, probeElevenLabsKey, type ProbeResult } from "../src/lib/probes.ts";

function allOk(): Record<string, ProbeResult> {
  return Object.fromEntries(CHECKS.map((c) => [c.id, { ok: true }]));
}

test("check ids and required set match the spec", () => {
  assert.deepEqual(
    CHECKS.map((c) => c.id),
    ["node", "ffmpeg", "ffprobe", "hyperframes", "chromium", "kokoro", "asr", "elevenlabs-key", "simctl", "adb", "maestro", "blender"],
  );
  assert.deepEqual(
    CHECKS.filter((c) => c.required).map((c) => c.id),
    ["node", "ffmpeg", "ffprobe", "hyperframes", "chromium", "kokoro", "asr"],
  );
});

test("all required ok → ok", () => assert.equal(evaluate(allOk()).ok, true));
test("missing optional maestro is still ok", () => assert.equal(evaluate({ ...allOk(), maestro: { ok: false } }).ok, true));
test("missing kokoro is not ok", () => assert.equal(evaluate({ ...allOk(), kokoro: { ok: false } }).ok, false));

test("a check with no result counts as failing", () => {
  const results = allOk();
  delete results.ffmpeg;
  const report = evaluate(results);
  assert.equal(report.ok, false);
  assert.equal(report.rows.find((r) => r.id === "ffmpeg")?.ok, false);
});

test("elevenlabs-key row never contains the key", async () => {
  const prev = process.env.ELEVENLABS_API_KEY;
  process.env.ELEVENLABS_API_KEY = "sk_secret";
  try {
    const r = await probeElevenLabsKey();
    assert.equal(r.detail, "present");
    assert.ok(!JSON.stringify(r).includes("sk_secret"));
    process.env.ELEVENLABS_API_KEY = "";
    assert.equal((await probeElevenLabsKey()).detail, "absent");
  } finally {
    if (prev === undefined) delete process.env.ELEVENLABS_API_KEY;
    else process.env.ELEVENLABS_API_KEY = prev;
  }
});
