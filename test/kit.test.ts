import { test } from "node:test";
import assert from "node:assert/strict";
import "../kit/lib/camera.js";
import "../kit/lib/cursor.js";
import "../kit/lib/captions.js";
import "../kit/lib/titles.js";
import type { CameraKey, CursorKey } from "../src/lib/zoomplan.ts";
import type { TimedWord } from "../src/lib/types.ts";

// The kit files are classic browser scripts; they register their functions on globalThis.DemoReel.
const DR = (globalThis as unknown as { DemoReel: Record<string, (...a: any[]) => any> }).DemoReel;
const STAGE = { w: 1728, h: 1080, scale: 1.2 };
const VP = { w: 1440, h: 900 };
const key = (t: number, x: number, y: number, zoom: number, dur = 0.5): CameraKey => ({ t, dur, x, y, zoom, ease: "power2.inOut", readable: zoom > 1.5 });

/** Records timeline calls the way GSAP would receive them. */
function fakeTimeline() {
  const calls: Array<{ op: string; target: unknown; vars: Record<string, any>; from?: Record<string, any>; at: number }> = [];
  const tl = {
    set: (target: unknown, vars: Record<string, any>, at: number) => (calls.push({ op: "set", target, vars, at }), tl),
    to: (target: unknown, vars: Record<string, any>, at: number) => (calls.push({ op: "to", target, vars, at }), tl),
    fromTo: (target: unknown, from: Record<string, any>, vars: Record<string, any>, at: number) => (calls.push({ op: "fromTo", target, from, vars, at }), tl),
  };
  return { tl, calls };
}

test("kit scripts register their functions", () => {
  for (const fn of ["cameraTransform", "applyCamera", "applyCursor", "groupCaptions", "mountCaptions", "titleIn"]) {
    assert.equal(typeof DR[fn], "function", fn);
  }
});

test("zoom 1 centred is identity", () => {
  assert.deepEqual(DR.cameraTransform({ t: 0, dur: 0.5, x: 720, y: 450, zoom: 1, ease: "power2.inOut", readable: false }, STAGE, VP), { scale: 1, x: 0, y: 0 });
});

test("zoom 2 on the centre is not clamped", () => {
  assert.deepEqual(DR.cameraTransform(key(0, 720, 450, 2), STAGE, VP), { scale: 2, x: -864, y: -540 });
});

test("zoom toward a corner is clamped to the stage edge", () => {
  assert.deepEqual(DR.cameraTransform(key(0, 0, 0, 2), STAGE, VP), { scale: 2, x: 0, y: 0 });
  assert.deepEqual(DR.cameraTransform(key(0, 1440, 900, 2), STAGE, VP), { scale: 2, x: -1728, y: -1080 });
});

test("applyCamera places each key at t - offset, chained from the previous state", () => {
  const { tl, calls } = fakeTimeline();
  const el = { id: "cam" };
  DR.applyCamera(tl, el, [key(0, 720, 450, 1, 0), key(1.4, 720, 450, 2), key(4.5, 720, 450, 1)], STAGE, VP, 1);
  assert.deepEqual(calls[0], { op: "set", target: el, vars: { scale: 1, x: 0, y: 0 }, at: 0 });
  assert.equal(calls[1].op, "fromTo");
  assert.ok(Math.abs(calls[1].at - 0.4) < 1e-9);
  assert.deepEqual(calls[1].from, { scale: 1, x: 0, y: 0 });
  assert.deepEqual({ scale: calls[1].vars.scale, x: calls[1].vars.x, y: calls[1].vars.y, duration: calls[1].vars.duration }, { scale: 2, x: -864, y: -540, duration: 0.5 });
  assert.deepEqual(calls[2].from, { scale: 2, x: -864, y: -540 });
  assert.ok(Math.abs(calls[2].at - 3.5) < 1e-9);
});

test("applyCamera folds moves finished before the scene starts into the opening state", () => {
  const { tl, calls } = fakeTimeline();
  DR.applyCamera(tl, {}, [key(0, 720, 450, 1, 0), key(1.4, 720, 450, 2), key(4.5, 720, 450, 1)], STAGE, VP, 2);
  assert.deepEqual(calls[0], { op: "set", target: {}, vars: { scale: 2, x: -864, y: -540 }, at: 0 });
  assert.equal(calls.length, 2);
  assert.ok(Math.abs(calls[1].at - 2.5) < 1e-9);
});

test("applyCursor animates children for press and visibility, never the cursor root's opacity", () => {
  const body = { part: "body" };
  const ripple = { part: "ripple" };
  const el = { querySelector: (s: string) => (s === ".dr-cursor-body" ? body : s === ".dr-cursor-ripple" ? ripple : null) };
  const keys: CursorKey[] = [
    { t: 1.3, dur: 0.15, x: 100, y: 100, action: "show" },
    { t: 1.45, dur: 0.47, x: 200, y: 150, action: "move" },
    { t: 1.92, dur: 0.1, x: 200, y: 150, action: "down" },
    { t: 2.02, dur: 0.1, x: 200, y: 150, action: "up" },
    { t: 3, dur: 0.15, x: 200, y: 150, action: "hide" },
  ];
  const { tl, calls } = fakeTimeline();
  DR.applyCursor(tl, el, keys, STAGE, VP, 0);
  for (const c of calls) {
    if (c.target === el) assert.ok(!("opacity" in c.vars) && !("autoAlpha" in c.vars) && !("visibility" in c.vars), `root tween ${JSON.stringify(c.vars)}`);
  }
  const down = calls.find((c) => c.target === body && c.vars.scale === 0.85)!;
  assert.ok(Math.abs(down.at - 1.92) < 1e-9);
  assert.ok(calls.some((c) => c.target === ripple && Math.abs(c.at - 1.92) < 1e-9));
  const move = calls.find((c) => c.target === el && c.op === "fromTo")!;
  assert.deepEqual([move.vars.x, move.vars.y], [200 * 1.2, 150 * 1.2]);
  const hide = calls.find((c) => c.target === body && c.vars.opacity === 0 && c.at === 3);
  assert.ok(hide, "hide fades the body");
});

const words = (spec: Array<[string, number, number]>): TimedWord[] => spec.map(([text, start, end], i) => ({ id: `w${i}`, text, start, end }));

test("captions break at sentence ends and pauses", () => {
  const w = words([["Ship", 0, 0.2], ["it.", 0.25, 0.4], ["Then", 0.45, 0.6], ["relax", 0.9, 1.1], ["now", 1.15, 1.3], ["please", 1.35, 1.6]]);
  const g = DR.groupCaptions(w);
  assert.equal(g[0].words.at(-1).text, "it.");
  assert.equal(g[0].end, 0.4);
  assert.ok(g.some((x: { words: TimedWord[] }) => x.words.at(-1)!.text === "Then"), "the pause after Then breaks");
});

test("captions never exceed max and avoid one-word leftovers", () => {
  const w = words(Array.from({ length: 12 }, (_, i) => [`w${i}`, i * 0.3, i * 0.3 + 0.25] as [string, number, number]));
  const g = DR.groupCaptions(w);
  assert.ok(g.every((x: { words: unknown[] }) => x.words.length <= 5));
  assert.deepEqual(g.map((x: { words: unknown[] }) => x.words.length), [4, 4, 4]);
  assert.deepEqual(g.map((x: { id: string }) => x.id), ["cg0", "cg1", "cg2"]);
});

test("captions cover every word once, in order", () => {
  const w = words([["Meet", 0, 0.2], ["Taskbox.", 0.25, 0.7], ["The", 0.9, 1], ["SaaS", 1.05, 1.4], ["for", 1.45, 1.55], ["launch", 1.6, 1.9], ["week.", 1.95, 2.3]]);
  const g = DR.groupCaptions(w);
  assert.deepEqual(g.flatMap((x: { words: TimedWord[] }) => x.words), w);
  for (const x of g) assert.equal(x.start, x.words[0].start);
});

test("titleIn presets tween the element at the given time", () => {
  for (const preset of ["mask", "scale"]) {
    const { tl, calls } = fakeTimeline();
    const el = {};
    DR.titleIn(tl, el, preset, 0.4);
    assert.equal(calls[0].op, "fromTo");
    assert.equal(calls[0].target, el);
    assert.equal(calls[0].at, 0.4);
  }
  assert.throws(() => DR.titleIn(fakeTimeline().tl, {}, "spin", 0), /preset/);
});
