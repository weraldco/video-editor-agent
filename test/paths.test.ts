import { test } from "node:test";
import assert from "node:assert/strict";
import { assertVideoName, videoDir, libraryDir, workspaceRoot } from "../src/lib/paths.ts";

test("valid names pass", () => assert.equal(assertVideoName("launch-week-2"), "launch-week-2"));

test("invalid names throw", () => {
  for (const bad of ["Launch", "a b", "../x", "x/y", "-x", "x-", "", "a--b"]) {
    assert.throws(() => assertVideoName(bad), /Invalid video name/, bad);
  }
});

test("videoDir honours DEMOREEL_HOME", () => {
  const prev = process.env.DEMOREEL_HOME;
  process.env.DEMOREEL_HOME = "/tmp/ws";
  try {
    assert.equal(workspaceRoot(), "/tmp/ws");
    assert.equal(videoDir("a"), "/tmp/ws/videos/a");
    assert.equal(libraryDir("sfx"), "/tmp/ws/library/sfx");
  } finally {
    if (prev === undefined) delete process.env.DEMOREEL_HOME;
    else process.env.DEMOREEL_HOME = prev;
  }
});

test("videoDir rejects invalid names", () => assert.throws(() => videoDir("../etc"), /Invalid video name/));
