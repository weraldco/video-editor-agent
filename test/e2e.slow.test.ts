import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { repoRoot } from "../src/lib/paths.ts";
import { hf, run } from "../src/lib/run.ts";
import { serveStatic } from "../src/lib/serve.ts";
import { cli, freshHome, slow } from "./helpers.ts";
import { assertReferenceResultFramed } from "./reference-framing.ts";

test("fixture app → narrated demo, keyless and reproducible", { ...slow, timeout: 900_000 }, async t => {
  delete process.env.ELEVENLABS_API_KEY;
  process.env.HF_HUB_OFFLINE = "1";
  process.env.HF_HUB_DISABLE_TELEMETRY = "1";
  process.env.DEMOREEL_VOICE_ENGINE = "kokoro";
  process.env.DEMOREEL_ASR_ENGINE = "whisper";
  const fixture = join(repoRoot(), "fixtures/reference-film");
  assert.ok(existsSync(join(fixture, "build.ts")), "reference film must exist");
  const { buildReferenceFilm } = await import("../fixtures/reference-film/build.ts");
  const home = freshHome();
  const app = await serveStatic(join(repoRoot(), "fixtures/sample-app"));
  t.after(() => app.close());
  const name = "e2e";
  const dir = join(home, "videos", name);
  t.diagnostic(`Acceptance artifacts: ${dir}`);
  async function command(args: string[]) {
    const r = await cli([...args, "--json"]);
    if (existsSync(dir)) appendFileSync(join(dir, "commands.jsonl"), JSON.stringify({ args, code: r.code }) + "\n");
    assert.equal(r.code, 0, `${args.join(" ")}\n${r.err}\n${r.out}`);
    return JSON.parse(r.out);
  }
  await command(["new", name, "--kind", "demo", "--app", app.url]);
  const result = await buildReferenceFilm(name, app.url, command);
  assertReferenceResultFramed(dir);
  assert.ok(result.total >= 30 && result.total <= 45, `duration ${result.total}`);
  const plan = JSON.parse(readFileSync(join(dir, "assets/ui/sample/zoomplan.json"), "utf8"));
  assert.ok(plan.camera.some((k: { zoom: number }) => k.zoom > 1));
  assert.ok(plan.cursor.some((k: { action: string }) => k.action === "down"));
  const timeline = JSON.parse(readFileSync(join(dir, "assets/vo/timeline.json"), "utf8"));
  assert.equal(timeline.scenes.length, 3);
  assert.ok(timeline.words.length > 60);
  const source = await command(["check", name]);
  assert.ok(!source.findings.some((f: { check: string }) => f.check.startsWith("hyperframes/contrast/")), JSON.stringify(source));
  writeFileSync(join(dir, "source-check.json"), JSON.stringify(source, null, 2));
  for (const target of ["a", "b"]) {
    const report = await command(["render", name, "--quality", "draft", "--output", join(dir, `renders/${target}.mp4`)]);
    assert.deepEqual([report.width, report.height, report.fps, report.audio], [1920, 1080, 60, true]);
    assert.ok(Math.abs(report.duration - timeline.total) < 0.05, JSON.stringify(report));
  }
  const hashes = [];
  for (const target of ["a", "b"]) {
    const r = await run("ffmpeg", ["-v", "error", "-i", join(dir, `renders/${target}.mp4`), "-map", "0:v:0", "-f", "framemd5", "-"]);
    assert.equal(r.code, 0, r.stderr);
    hashes.push(r.stdout);
  }
  assert.equal(hashes[0], hashes[1], "decoded frames must match across independent renders");
  const checked = await command(["check", name, "--render", join(dir, "renders/a.mp4")]);
  writeFileSync(join(dir, "render-check.json"), JSON.stringify(checked, null, 2));
  assert.equal(checked.errors, 0);
  assert.ok(!checked.findings.some((f: { check: string }) => f.check === "loudness"), JSON.stringify(checked));
  const audio = await hf(["audio", join(dir, "renders/a.mp4"), "--only", "loudness", "--json"]);
  assert.equal(audio.code, 0, audio.stderr);
  writeFileSync(join(dir, "loudness.json"), audio.stdout);
  writeFileSync(join(dir, "acceptance.json"), JSON.stringify({ dir, total: timeline.total, framesIdentical: true, errors: checked.errors, warnings: checked.warnings }, null, 2));
});
