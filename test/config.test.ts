import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultsFor, dimsFor, readConfig, writeConfig, voiceDefaults } from "../src/lib/config.ts";

test("demo defaults", () => {
  const c = defaultsFor("demo", "16:9");
  assert.equal(c.fps, 60);
  assert.equal(c.captions, true);
  assert.deepEqual(c.voice, { engine: "kokoro", id: "af_heart", speed: 1 });
});

test("marketing and launch default to 30 fps without captions", () => {
  for (const kind of ["marketing", "launch"] as const) {
    const c = defaultsFor(kind, "16:9");
    assert.equal(c.fps, 30);
    assert.equal(c.captions, false);
  }
});

test("vertical turns captions on", () => assert.equal(defaultsFor("marketing", "9:16").captions, true));

test("dims", () => {
  assert.deepEqual(dimsFor("16:9"), { w: 1920, h: 1080 });
  assert.deepEqual(dimsFor("9:16"), { w: 1080, h: 1920 });
  assert.deepEqual(dimsFor("1:1"), { w: 1080, h: 1080 });
});

test("elevenlabs voice defaults", () =>
  assert.deepEqual(voiceDefaults("elevenlabs"), { engine: "elevenlabs", id: "JBFqnCBsd6RMkjVDRZzb", model: "eleven_v4", speed: 1 }));

test("config round-trips through YAML", async () => {
  const prev = process.env.DEMOREEL_HOME;
  process.env.DEMOREEL_HOME = mkdtempSync(join(tmpdir(), "dr-cfg-"));
  try {
    mkdirSync(join(process.env.DEMOREEL_HOME, "videos", "rt"), { recursive: true });
    const cfg = { ...defaultsFor("launch", "1:1"), app: { url: "https://example.com" } };
    await writeConfig("rt", cfg);
    assert.deepEqual(await readConfig("rt"), cfg);
  } finally {
    if (prev === undefined) delete process.env.DEMOREEL_HOME;
    else process.env.DEMOREEL_HOME = prev;
  }
});
