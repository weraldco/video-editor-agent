import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "../src/cli.ts";
import "../src/commands/index.ts";

const slow = { skip: !process.env.DEMOREEL_SLOW && "set DEMOREEL_SLOW=1" };

async function inHome<T>(home: string, fn: () => Promise<T>): Promise<T> {
  const prev = process.env.DEMOREEL_HOME;
  process.env.DEMOREEL_HOME = home;
  try {
    return await fn();
  } finally {
    if (prev === undefined) delete process.env.DEMOREEL_HOME;
    else process.env.DEMOREEL_HOME = prev;
  }
}

test("new creates a complete project", slow, async () => {
  const home = mkdtempSync(join(tmpdir(), "dr-new-"));
  await inHome(home, async () => {
    assert.equal(await main(["new", "t1", "--kind", "demo"]), 0);
    const dir = join(home, "videos", "t1");
    for (const f of ["index.html", "demo.yaml", "lib/gsap.min.js", "flows", "script", "assets/ui", "assets/vo", "renders", "kit"]) {
      assert.ok(existsSync(join(dir, f)), `missing ${f}`);
    }
    const html = readFileSync(join(dir, "index.html"), "utf8");
    assert.match(html, /data-width="1920"/);
    assert.match(html, /src="lib\/gsap\.min\.js"/);
    assert.doesNotMatch(html, /cdn\.jsdelivr|https?:\/\//);
  });
});

test("new refuses an existing project", slow, async () => {
  const home = mkdtempSync(join(tmpdir(), "dr-new-"));
  await inHome(home, async () => {
    assert.equal(await main(["new", "t2", "--kind", "demo"]), 0);
    const before = readdirSync(join(home, "videos", "t2")).sort();
    assert.equal(await main(["new", "t2", "--kind", "demo"]), 1);
    assert.deepEqual(readdirSync(join(home, "videos", "t2")).sort(), before);
  });
});

test("new works in a workspace path with spaces", slow, async () => {
  const home = join(mkdtempSync(join(tmpdir(), "dr-new-")), "My Apps");
  await inHome(home, async () => {
    assert.equal(await main(["new", "t3", "--kind", "launch", "--aspect", "9:16"]), 0);
    assert.match(readFileSync(join(home, "videos", "t3", "index.html"), "utf8"), /data-width="1080"/);
  });
});

test("new rejects a bad kind with a usage error", async () => {
  assert.equal(await main(["new", "t4", "--kind", "trailer"]), 2);
});
