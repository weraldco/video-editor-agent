import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, lstatSync, readFileSync, readdirSync, readlinkSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { HYPERFRAMES_VERSION } from "../src/lib/run.ts";
import { repoRoot } from "../src/lib/paths.ts";

const root = repoRoot();
const lock = JSON.parse(readFileSync(join(root, ".agents/skills/vendor/skills-lock.json"), "utf8"));

test("lock matches the pinned CLI", () => assert.equal(lock.hyperframesVersion, HYPERFRAMES_VERSION));

test("every .claude/skills entry is a relative symlink to a SKILL.md", () => {
  const dir = join(root, ".claude/skills");
  const entries = readdirSync(dir);
  for (const name of lock.skills) assert.ok(entries.includes(name), `missing link for ${name}`);
  for (const name of entries) {
    const link = join(dir, name);
    if (!lstatSync(link).isSymbolicLink()) continue; // demoreel's own skills are real folders
    const target = readlinkSync(link);
    assert.ok(!isAbsolute(target), `${name} link is absolute`);
    assert.ok(existsSync(join(resolve(dir, target), "SKILL.md")), `${name} has no SKILL.md`);
  }
});
