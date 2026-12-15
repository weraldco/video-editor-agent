import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parse } from "yaml";
import { COMMANDS } from "../src/commands/index.ts";
import { repoRoot } from "../src/lib/paths.ts";

const root = repoRoot();
const names = ["demoreel", "demoreel-capture", "demoreel-audio"];
function documents(): string[] {
  const files = [join(root, "AGENTS.md")];
  for (const name of names) {
    const dir = join(root, ".agents/skills", name);
    files.push(join(dir, "SKILL.md"));
    for (const file of readdirSync(join(dir, "references"))) files.push(join(dir, "references", file));
  }
  return files;
}

test("every demoreel skill is discoverable by Codex and Claude", () => {
  for (const name of names) {
    const file = join(root, ".agents/skills", name, "SKILL.md");
    const text = readFileSync(file, "utf8");
    const front = text.match(/^---\n([\s\S]*?)\n---/);
    assert.ok(front, file);
    const meta = parse(front[1]);
    assert.equal(meta.name, name);
    assert.ok(meta.description.startsWith("Use when"));
    assert.ok(meta.description.length < 1024);
    assert.equal(realpathSync(join(root, ".claude/skills", name, "SKILL.md")), file);
  }
});

test("every local reference in skills and AGENTS resolves", () => {
  for (const file of documents()) {
    const text = readFileSync(file, "utf8");
    const links = [...text.matchAll(/\]\(([^)]+)\)/g)].map(m => m[1]);
    const paths = [...text.matchAll(/`((?:\.agents\/|kit\/|docs\/)[^`*<>]+)`/g)].map(m => m[1]);
    for (const link of links) {
      if (/^(?:https?:|#)/.test(link)) continue;
      assert.ok(existsSync(resolve(dirname(file), link.split("#")[0])), `${file}: ${link}`);
    }
    for (const path of paths) assert.ok(existsSync(join(root, path)), `${file}: ${path}`);
  }
});

test("every documented demoreel command is implemented", () => {
  for (const file of documents()) {
    for (const match of readFileSync(file, "utf8").matchAll(/`demoreel ([a-z-]+)/g)) {
      assert.ok(Object.hasOwn(COMMANDS, match[1]), `${file}: ${match[0]}`);
    }
  }
});

test("skills never instruct exposing credential or auth files", () => {
  for (const file of documents()) {
    for (const line of readFileSync(file, "utf8").split("\n")) {
      // Negative instructions are allowed; affirmative shell recipes are not.
      if (/\b(?:never|do not|must not)\b/i.test(line)) continue;
      assert.doesNotMatch(line, /\b(cat|open|read|print|show)\b.*(?:\.env\.local|\.auth\/)/i, file);
    }
  }
});
