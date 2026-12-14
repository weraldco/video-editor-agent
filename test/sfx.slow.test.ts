import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { SFX_KINDS, SFX_VARIANTS, generateSfx } from "../src/audio/sfx.ts";
import { durationOf, run } from "../src/lib/run.ts";
import { slow } from "./helpers.ts";

const BOUNDS: Record<string, [number, number]> = {
  click: [0.01, 0.12],
  tap: [0.01, 0.12],
  "type-tick": [0.01, 0.12],
  "soft-pop": [0.01, 0.25],
  whoosh: [0.4, 0.9],
  "swoosh-up": [0.4, 0.9],
  success: [0.5, 1.2],
};

const kindOf = (file: string) => basename(file, ".wav").replace(/-\d+$/, "");
const md5 = (file: string) => createHash("md5").update(readFileSync(file)).digest("hex");

test("sfx pack has 21 files within duration bounds", slow, async () => {
  const files = await generateSfx(mkdtempSync(join(tmpdir(), "dr-sfx-")));
  assert.equal(files.length, SFX_KINDS.length * SFX_VARIANTS);
  assert.equal(files.length, 21);
  for (const f of files) {
    const [lo, hi] = BOUNDS[kindOf(f)];
    const d = await durationOf(f);
    assert.ok(d >= lo && d <= hi, `${basename(f)}: ${d} s not in [${lo}, ${hi}]`);
  }
});

test("sfx are deterministic", slow, async () => {
  const a = await generateSfx(mkdtempSync(join(tmpdir(), "dr-sfx-a-")));
  const b = await generateSfx(mkdtempSync(join(tmpdir(), "dr-sfx-b-")));
  assert.deepEqual(a.map(md5), b.map(md5));
  assert.equal(new Set(a.map(md5)).size, a.length, "every variant differs");
});

test("sfx peak at or below -1 dBTP and are not silent", slow, async () => {
  const files = await generateSfx(mkdtempSync(join(tmpdir(), "dr-sfx-p-")));
  for (const f of files) {
    const r = await run("ffmpeg", ["-hide_banner", "-nostats", "-i", f, "-af", "ebur128=peak=true,volumedetect", "-f", "null", "-"]);
    const tp = Number(r.stderr.match(/True peak:\s*\n\s*Peak:\s*(-?[\d.]+|-inf)/)?.[1]);
    const max = Number(r.stderr.match(/max_volume: (-?[\d.]+) dB/)?.[1]);
    assert.ok(tp <= -1, `${basename(f)}: true peak ${tp} dBTP`);
    assert.ok(max > -30, `${basename(f)}: max volume ${max} dB`);
  }
});

test("generateSfx skips existing files unless regen", slow, async () => {
  const dir = mkdtempSync(join(tmpdir(), "dr-sfx-r-"));
  const first = await generateSfx(dir);
  const before = statSync(first[0]).mtimeMs;
  await new Promise((r) => setTimeout(r, 20));
  await generateSfx(dir);
  assert.equal(statSync(first[0]).mtimeMs, before);
  await generateSfx(dir, true);
  assert.notEqual(statSync(first[0]).mtimeMs, before);
});
