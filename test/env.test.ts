import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadEnv, hasElevenLabsKey } from "../src/lib/env.ts";

function withKey<T>(value: string | undefined, fn: () => T): T {
  const prev = process.env.ELEVENLABS_API_KEY;
  if (value === undefined) delete process.env.ELEVENLABS_API_KEY;
  else process.env.ELEVENLABS_API_KEY = value;
  try {
    return fn();
  } finally {
    if (prev === undefined) delete process.env.ELEVENLABS_API_KEY;
    else process.env.ELEVENLABS_API_KEY = prev;
  }
}

test("exported key wins over .env.local", () => {
  const dir = mkdtempSync(join(tmpdir(), "dr-env-"));
  writeFileSync(join(dir, ".env.local"), "ELEVENLABS_API_KEY=file\nDEMOREEL_STYLE=clean\n");
  withKey("shell", () => {
    loadEnv(dir);
    assert.equal(process.env.ELEVENLABS_API_KEY, "shell");
    assert.equal(process.env.DEMOREEL_STYLE, "clean");
  });
  delete process.env.DEMOREEL_STYLE;
});

test(".env.local fills an unset key", () => {
  const dir = mkdtempSync(join(tmpdir(), "dr-env-"));
  writeFileSync(join(dir, ".env.local"), "ELEVENLABS_API_KEY=file\n");
  withKey(undefined, () => {
    loadEnv(dir);
    assert.equal(process.env.ELEVENLABS_API_KEY, "file");
  });
});

test("missing .env.local is fine", () => {
  const dir = mkdtempSync(join(tmpdir(), "dr-env-"));
  assert.doesNotThrow(() => loadEnv(dir));
});

test("hasElevenLabsKey is false for empty value", () => withKey("", () => assert.equal(hasElevenLabsKey(), false)));
test("hasElevenLabsKey is true for a value", () => withKey("sk_x", () => assert.equal(hasElevenLabsKey(), true)));
