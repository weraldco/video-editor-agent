import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defaultCameraOpts, planCamera, planCursor, readableZoom, stageScale, type CameraKey } from "../src/lib/zoomplan.ts";
import { defaultsFor, writeConfig } from "../src/lib/config.ts";
import type { Box, CaptureEvent, EventLog } from "../src/lib/types.ts";
import { cli, freshHome } from "./helpers.ts";

const LOG = (events: CaptureEvent[], duration = 10): EventLog => ({ viewport: { w: 1440, h: 900, scale: 2 }, fps: 60, duration, events });
const O = defaultCameraOpts({ w: 1920, h: 1080 });
const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });
const centre = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const click = (t: number, b: Box): CaptureEvent => ({ t, type: "click", box: b, point: centre(b) });
const hover = (t: number, b: Box): CaptureEvent => ({ t, type: "hover", box: b, point: centre(b) });
const type = (t: number, end: number, b: Box): CaptureEvent => ({ t, end, type: "type", box: b, point: centre(b), text: "Launch week" });
const goto = (t: number): CaptureEvent => ({ t, type: "goto", url: "/" });
const b1 = box(1150, 70, 132, 36);
const b1Neighbour = box(1300, 70, 100, 36);
const zoomedIn = (k: CameraKey[]) => k.filter((x) => x.zoom > 1);

test("stage scale and readable zoom at 1080p", () => {
  assert.ok(Math.abs(stageScale(LOG([]), O) - 1.2) < 1e-9);
  assert.ok(Math.abs(readableZoom(LOG([]), O) - 1.548) < 0.01);
});

test("first key is the whole stage at t=0", () => {
  assert.deepEqual(planCamera(LOG([]), O), [{ t: 0, dur: 0, x: 720, y: 450, zoom: 1, ease: "none", readable: false }]);
});

test("one click zooms in before it", () => {
  const k = planCamera(LOG([click(2, b1)]), O);
  assert.equal(k[0].zoom, 1);
  assert.ok(Math.abs(k[1].t - 1.4) < 1e-6);
  assert.equal(k[1].dur, 0.5);
  assert.ok(k[1].zoom >= 1.548 && k[1].zoom <= 2);
  assert.equal(k[1].readable, true);
  assert.deepEqual([k[1].x, k[1].y], [1216, 88]);
});

test("close clicks merge into one shot", () => {
  assert.equal(zoomedIn(planCamera(LOG([click(2, b1), click(2.8, b1Neighbour)]), O)).length, 1);
});

test("far-apart clicks get separate shots", () => {
  const k = planCamera(LOG([click(2, b1), click(3.5, box(100, 700, 120, 40))]), O);
  assert.equal(zoomedIn(k).length, 2);
});

test("a click whose union no longer fits starts a new shot", () => {
  const k = planCamera(LOG([click(2, box(40, 40, 100, 30)), click(2.5, box(1300, 820, 100, 30))]), O);
  assert.equal(zoomedIn(k).length, 2);
});

test("huge box fits instead of reading", () => {
  const k = planCamera(LOG([click(2, box(0, 0, 1400, 880))]), O)[1];
  assert.ok(k.zoom < 1.548);
  assert.ok(k.zoom >= 1);
  assert.equal(k.readable, false);
});

test("idle zooms out", () => {
  const k = planCamera(LOG([click(2, b1)]), O);
  const out = k.find((x, i) => i > 1 && x.zoom === 1)!;
  assert.ok(Math.abs(out.t - 4.5) < 1e-6, `zoom-out at ${out.t}`);
});

test("goto zooms out before it", () => {
  const k = planCamera(LOG([click(2, b1), goto(4), click(6, b1)]), O);
  const out = k.find((x, i) => i > 1 && x.zoom === 1)!;
  assert.ok(out.t + out.dur <= 4 + 1e-9, `zoom-out ends at ${out.t + out.dur}`);
  assert.equal(zoomedIn(k).length, 2);
});

test("typing keeps the shot alive past its end", () => {
  const field = box(500, 300, 400, 40);
  const k = planCamera(LOG([click(2, field), type(2.3, 6, field)]), O);
  const out = k.find((x, i) => i > 1 && x.zoom === 1)!;
  assert.ok(Math.abs(out.t - 8.5) < 1e-6, `zoom-out at ${out.t}`);
});

test("keys never overlap", () => {
  const events: CaptureEvent[] = [
    click(0.2, b1), hover(0.5, b1Neighbour), goto(0.9), click(1.0, box(200, 200, 80, 30)), type(1.1, 1.6, box(200, 260, 300, 40)),
    click(1.7, box(1300, 800, 100, 40)), { t: 2.0, type: "press", label: "Enter" }, { t: 2.2, end: 3.1, type: "scroll", box: box(0, 600, 1440, 300) },
    click(3.2, b1), goto(3.3), hover(3.35, box(700, 400, 60, 60)), click(9.0, b1),
  ];
  const k = planCamera(LOG(events), O);
  for (let i = 1; i < k.length; i++) assert.ok(k[i].t >= k[i - 1].t + k[i - 1].dur - 1e-9, `key ${i} at ${k[i].t} overlaps ${k[i - 1].t}+${k[i - 1].dur}`);
  assert.deepEqual(planCamera(LOG(events), O), k, "deterministic");
});

test("cursor presses on the verb", () => {
  const c = planCursor(LOG([click(2, b1)]));
  assert.equal(c.find((x) => x.action === "down")!.t, 2 - 0.08);
  assert.equal(c.find((x) => x.action === "up")!.t, 2 - 0.08 + 0.1);
  const move = c.find((x) => x.action === "move")!;
  assert.ok(Math.abs(move.t + move.dur - (2 - 0.08)) < 1e-9);
  assert.deepEqual([move.x, move.y], [1216, 88]);
  assert.equal(c[0].action, "show");
});

test("cursor hides while typing", () => {
  const field = box(500, 300, 400, 40);
  const c = planCursor(LOG([click(2, field), type(3, 4, field)]));
  assert.equal(c.find((x) => x.action === "hide")!.t, 3);
  assert.equal(c.filter((x) => x.action === "show").at(-1)!.t, 4);
});

test("cursor keys never overlap", () => {
  const c = planCursor(LOG([click(0.1, b1), click(0.3, b1Neighbour), hover(0.35, box(10, 10, 20, 20)), type(0.4, 0.5, b1), click(0.55, b1)]));
  for (let i = 1; i < c.length; i++) assert.ok(c[i].t >= c[i - 1].t + c[i - 1].dur - 1e-9, `cursor key ${i}`);
});

test("zoomplan command writes the plan next to the take", async () => {
  const home = freshHome();
  const dir = join(home, "videos", "zp");
  mkdirSync(join(dir, "assets/ui/signup"), { recursive: true });
  writeFileSync(join(dir, "index.html"), "<div></div>");
  await writeConfig("zp", defaultsFor("demo", "16:9"));
  writeFileSync(join(dir, "assets/ui/signup/events.json"), JSON.stringify(LOG([click(2, b1)])));
  const r = await cli(["zoomplan", "zp", "--flow", "signup"]);
  assert.equal(r.code, 0, r.err);
  const plan = JSON.parse(readFileSync(join(dir, "assets/ui/signup/zoomplan.json"), "utf8"));
  assert.deepEqual(Object.keys(plan).sort(), ["camera", "cursor", "stage", "viewport"]);
  assert.deepEqual(plan.stage, { pad: 96, scale: 1.2 });
  assert.equal(plan.camera.length, 3);

  assert.equal((await cli(["zoomplan", "zp", "--flow", "../x"])).code, 2);
  assert.equal((await cli(["zoomplan", "zp"])).code, 2);
  const missing = await cli(["zoomplan", "zp", "--flow", "nope"]);
  assert.equal(missing.code, 1);
  assert.match(missing.err, /capture/);
  assert.equal(existsSync(join(dir, "assets/ui/nope/zoomplan.json")), false);
});
