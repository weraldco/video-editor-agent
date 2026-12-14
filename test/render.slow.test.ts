import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { freezeStretches } from "../src/check/checks.ts";
import { run } from "../src/lib/run.ts";
import { cli, slow } from "./helpers.ts";
import { kitProject } from "./kit-project.ts";

test("freeze detection ignores the end-card tail", slow, async () => {
  // 2 s motion, 4 s still, 2 s motion, 3.5 s still to the end (an end card): one finding, the middle hold.
  const file = join(mkdtempSync(join(tmpdir(), "dr-freeze-")), "film.mp4");
  const seg = "size=640x360:rate=30";
  const r = await run("ffmpeg", [
    "-y", "-v", "error",
    "-f", "lavfi", "-i", `testsrc2=${seg}:d=2`,
    "-f", "lavfi", "-i", `color=c=gray:${seg}:d=4`,
    "-f", "lavfi", "-i", `testsrc2=${seg}:d=2`,
    "-f", "lavfi", "-i", `color=c=navy:${seg}:d=3.5`,
    "-filter_complex", "[0:v][1:v][2:v][3:v]concat=n=4:v=1:a=0,format=yuv420p[v]",
    "-map", "[v]", "-c:v", "libx264", file,
  ]);
  assert.equal(r.code, 0, r.stderr);
  const f = await freezeStretches(file);
  assert.equal(f.length, 1, JSON.stringify(f));
  assert.equal(f[0].level, "warn");
  assert.ok(Math.abs(f[0].at! - 2) < 0.1, `at ${f[0].at}`);
});

test("check command reports demoreel findings, appends REVIEW.md, exits 1 on errors", slow, async () => {
  const dir = await kitProject("checkme");
  mkdirSync(join(dir, "assets/vo"), { recursive: true });
  writeFileSync(join(dir, "assets/vo/timeline.json"), JSON.stringify({ lead: 0.3, gap: 0.4, preroll: 0.15, speechEnd: 17, total: 20, scenes: [], words: [] }));
  const r = await cli(["check", "checkme"]);
  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.out, /duration/);
  const review = readFileSync(join(dir, "REVIEW.md"), "utf8");
  assert.match(review, /## demoreel check \d{4}-\d{2}-\d{2}T/);
  assert.match(review, /root data-duration is 14 s but the voice timeline is 20 s/);
});

test("render command renders and reports the file's facts", slow, async () => {
  const dir = await kitProject("renderme");
  const r = await cli(["render", "renderme", "--quality", "draft", "--json"]);
  assert.equal(r.code, 0, r.err);
  const report = JSON.parse(r.out);
  assert.ok(existsSync(report.path), report.path);
  assert.ok(report.path.startsWith(join(dir, "renders")), report.path);
  assert.deepEqual([report.width, report.height, report.fps], [1920, 1080, 60]);
  assert.ok(Math.abs(report.duration - 14) < 0.1, `duration ${report.duration}`);
  assert.equal(report.audio, false);
});
