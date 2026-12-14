import { test } from "node:test";
import assert from "node:assert/strict";
import { EventRecorder } from "../src/lib/events.ts";

const VP = { w: 1440, h: 900, scale: 2 };

test("events carry the current mark", () => {
  const r = new EventRecorder(VP, 60);
  r.mark("02-problem");
  r.add({ t: 1, type: "click" });
  assert.equal(r.finish(5).events[0].scene, "02-problem");
});

test("events before any mark have no scene", () => {
  const r = new EventRecorder(VP, 60);
  r.add({ t: 0.5, type: "goto", url: "/" });
  assert.equal(r.finish(1).events[0].scene, undefined);
});

test("events are sorted and duration recorded", () => {
  const r = new EventRecorder(VP, 60);
  r.add({ t: 2, type: "click" });
  r.add({ t: 1, type: "hover" });
  const log = r.finish(5);
  assert.deepEqual(log.events.map((e) => e.t), [1, 2]);
  assert.equal(log.duration, 5);
  assert.equal(log.fps, 60);
  assert.deepEqual(log.viewport, VP);
});
