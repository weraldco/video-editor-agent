import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { hf } from "../src/lib/run.ts";

test("HyperFrames child disables registry checks and automatic installs", async () => {
  const work = mkdtempSync(join(tmpdir(), "dr-child-env-"));
  const report = join(work, "flags.json");
  const preload = join(work, "guard.mjs");
  writeFileSync(preload, `import { writeFileSync } from 'node:fs';
const flags = { updates: process.env.HYPERFRAMES_NO_UPDATE_CHECK, installs: process.env.HYPERFRAMES_NO_AUTO_INSTALL };
writeFileSync(${JSON.stringify(report)}, JSON.stringify(flags));
if (flags.updates !== '1' || flags.installs !== '1') process.exit(91);
`);
  const previous = process.env.NODE_OPTIONS;
  process.env.NODE_OPTIONS = `${previous ?? ""} --import=${pathToFileURL(preload).href}`.trim();
  try {
    const result = await hf(["--version"]);
    assert.equal(result.code, 0, "child must receive offline/pinning controls before CLI startup");
    assert.deepEqual(JSON.parse(readFileSync(report, "utf8")), { updates: "1", installs: "1" });
    assert.match(result.stdout, /0\.10\.43/);
  } finally {
    if (previous === undefined) delete process.env.NODE_OPTIONS;
    else process.env.NODE_OPTIONS = previous;
  }
});
