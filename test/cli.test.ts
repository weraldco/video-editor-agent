import { test } from "node:test";
import assert from "node:assert/strict";
import { main, COMMANDS } from "../src/cli.ts";

async function capture(fn: () => Promise<number>): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const log = console.log;
  const error = console.error;
  console.log = (...a: unknown[]) => void out.push(a.join(" "));
  console.error = (...a: unknown[]) => void err.push(a.join(" "));
  try {
    const code = await fn();
    return { code, out: out.join("\n"), err: err.join("\n") };
  } finally {
    console.log = log;
    console.error = error;
  }
}

test("--help lists every registered command and exits 0", async () => {
  const { code, out } = await capture(() => main(["--help"]));
  assert.equal(code, 0);
  for (const name of Object.keys(COMMANDS)) assert.match(out, new RegExp(`\\b${name}\\b`));
  assert.match(out, /Usage: demoreel/);
});

test("no arguments prints help and exits 0", async () => {
  const { code, out } = await capture(() => main([]));
  assert.equal(code, 0);
  assert.match(out, /Usage: demoreel/);
});

test("unknown command exits 2", async () => {
  const { code, err } = await capture(() => main(["nope"]));
  assert.equal(code, 2);
  assert.match(err, /Unknown command: nope/);
});
