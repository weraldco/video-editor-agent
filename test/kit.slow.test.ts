import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { repoRoot } from "../src/lib/paths.ts";
import { hf, run } from "../src/lib/run.ts";
import { cli, freshHome, slow } from "./helpers.ts";

const SCENES = ["scene-title", "scene-capture", "end-card", "transition-mask-wipe", "captions"];

/** Assemble a demo project the way the skill tells the agent to: root + scene templates + a take + captions. */
export async function kitProject(name: string): Promise<string> {
  const home = freshHome();
  const created = await cli(["new", name, "--kind", "demo"]);
  assert.equal(created.code, 0, created.err);
  const dir = join(home, "videos", name);
  const takeDir = join(dir, "assets/ui/demo");
  mkdirSync(takeDir, { recursive: true });
  const take = await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=2880x1800:rate=60", "-t", "8", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-crf", "28", join(takeDir, "take.mp4")]);
  assert.equal(take.code, 0, take.stderr);

  const templates = join(repoRoot(), "kit/templates");
  copyFileSync(join(templates, "root.html"), join(dir, "index.html"));
  for (const s of SCENES) copyFileSync(join(templates, `${s}.html`), join(dir, "compositions", `${s}.html`));

  const words = ["Meet", "Taskbox.", "Plans", "start", "at", "$49."].map((text, i) => ({ id: `w${i}`, text, start: 3.4 + i * 0.4, end: 3.4 + i * 0.4 + 0.3 }));
  const captions = join(dir, "compositions/captions.html");
  const html = readFileSync(captions, "utf8").replace(/(<script type="application\/json" id="captions-words">)[\s\S]*?(<\/script>)/, `$1${JSON.stringify(words)}$2`);
  assert.match(html, /"Taskbox\."/);
  writeFileSync(captions, html);
  return dir;
}

test("kit demo project passes hyperframes check", slow, async () => {
  const dir = await kitProject("kitdemo");
  const r = await hf(["check", "--json"], { cwd: dir });
  const report = JSON.parse(r.stdout);
  const sections = ["lint", "runtime", "layout", "motion", "contrast", "craft", "audio"];
  const errors = sections.flatMap((s) => (report[s]?.findings ?? report[s]?.issues ?? []).filter((f: { severity: string }) => f.severity === "error").map((f: { code: string; message: string }) => `${s}: ${f.code} ${f.message}`));
  const errorCount = sections.reduce((n, s) => n + (report[s]?.errorCount ?? 0), 0);
  assert.equal(errorCount, 0, errors.join("\n") || JSON.stringify(report).slice(0, 2000));
  assert.equal(report.browserSkipped, false);
});
