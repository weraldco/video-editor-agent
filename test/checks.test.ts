import { test } from "node:test";
import assert from "node:assert/strict";
import { captionOverlaps, durationMismatch, loudnessIssues, pendingEdits, remoteAssets, unreadableShots } from "../src/check/checks.ts";
import { buildTimeline, type Timeline } from "../src/lib/timeline.ts";
import type { CaptureEvent } from "../src/lib/types.ts";
import type { CameraKey } from "../src/lib/zoomplan.ts";

/** A one-scene film whose voice runs 0.3–9.3 s; total = 9.3 + endHold. */
const tl = (total: number): Timeline =>
  buildTimeline([{ id: "a", audio: "assets/vo/a.wav", duration: 9, words: [] }], { lead: 0.3, endHold: total - 9.3 });

const rootWithDuration = (d: number) => `<div id="root" data-composition-id="main" data-start="0" data-duration="${d}" data-width="1920" data-height="1080"></div>`;

function rootMatching(t: Timeline): string {
  const scenes = t.scenes
    .map((s) => `<div id="scene-${s.id}" data-composition-id="scene-${s.id}" data-start="${s.window.start}" data-duration="${s.window.duration}" data-track-index="1"></div>`)
    .join("\n");
  const voice = t.scenes.map((s) => `<audio id="vo-${s.id}" class="clip" src="${s.audio}" data-start="${s.start}" data-duration="${s.duration}" data-track-index="20"></audio>`).join("\n");
  return `<div id="root" data-composition-id="main" data-start="0" data-duration="${t.total}">\n${scenes}\n${voice}\n</div>`;
}

test("duration mismatch is an error", () => {
  const f = durationMismatch(rootWithDuration(10), tl(12));
  assert.equal(f.length, 1);
  assert.equal(f[0].level, "error");
  assert.match(f[0].message, /10.*12|12.*10/);
});

test("matching duration passes", () => assert.deepEqual(durationMismatch(rootWithDuration(12), tl(12)), []));

test("zero pending edits passes", () => assert.deepEqual(pendingEdits(rootMatching(tl(12)), tl(12)), []));

test("pending edits are an error with their count", () => {
  const html = rootMatching(tl(12)).replace('data-start="0.3"', 'data-start="1"');
  const f = pendingEdits(html, tl(12));
  assert.equal(f.length, 1);
  assert.equal(f[0].level, "error");
  assert.match(f[0].message, /\d+ edit/);
});

test("remote assets are errors", () => {
  assert.equal(remoteAssets('<img src="https://x/y.png">').length, 1);
  assert.equal(remoteAssets('<script src="lib/gsap.min.js"></script>').length, 0);
  assert.equal(remoteAssets("background:url(//cdn/x.png)").length, 1);
  assert.equal(remoteAssets(`<link href='http://fonts.example/x.css' rel="stylesheet">`).length, 1);
  assert.equal(remoteAssets('<a data-note="see https://example.com">x</a>').length, 0);
  assert.equal(remoteAssets('<img src="https://x/y.png">')[0].level, "error");
});

test("loudness", () => {
  assert.deepEqual(loudnessIssues({ lufs: -15, truePeak: -1.5 }), []);
  assert.equal(loudnessIssues({ lufs: -15, truePeak: -0.2 })[0].level, "error");
  assert.equal(loudnessIssues({ lufs: -20, truePeak: -3 })[0].level, "warn");
  assert.equal(loudnessIssues({ lufs: -12, truePeak: -3 })[0].level, "warn");
});

test("unreadable shot warns with time", () => {
  const f = unreadableShots([{ t: 3, dur: 0.5, x: 0, y: 0, zoom: 1.2, ease: "", readable: false }]);
  assert.equal(f.length, 1);
  assert.equal(f[0].at, 3);
  assert.equal(f[0].level, "warn");
  assert.deepEqual(unreadableShots([{ t: 0, dur: 0, x: 720, y: 450, zoom: 1, ease: "none", readable: false }]), []);
});

test("caption band overlap warns", () => {
  const camera: CameraKey[] = [{ t: 0, dur: 0, x: 720, y: 450, zoom: 1, ease: "none", readable: false }];
  const frame = { w: 1920, h: 1080 };
  const stage = { w: 1728, h: 1080, scale: 1.2 };
  const viewport = { w: 1440, h: 900 };
  const band = { x: 0, y: 1080 * 0.82, w: 1920, h: 1080 * 0.18 };
  const bottom: CaptureEvent = { t: 2, type: "click", box: { x: 600, y: 850, w: 200, h: 40 } };
  const top: CaptureEvent = { t: 2, type: "click", box: { x: 600, y: 40, w: 200, h: 40 } };
  const hit = captionOverlaps(camera, [bottom], band, frame, stage, viewport);
  assert.equal(hit.length, 1);
  assert.equal(hit[0].at, 2);
  assert.deepEqual(captionOverlaps(camera, [top], band, frame, stage, viewport), []);
});

test("caption band overlap follows the camera", () => {
  // Zoomed 2× on the top-left corner: a box near the viewport's vertical middle lands in the bottom band.
  const camera: CameraKey[] = [
    { t: 0, dur: 0, x: 720, y: 450, zoom: 1, ease: "none", readable: false },
    { t: 1, dur: 0.5, x: 0, y: 0, zoom: 2, ease: "power3.inOut", readable: true },
  ];
  const mid: CaptureEvent = { t: 2, type: "click", box: { x: 100, y: 380, w: 100, h: 40 } };
  const f = captionOverlaps(camera, [mid], { x: 0, y: 885.6, w: 1920, h: 194.4 }, { w: 1920, h: 1080 }, { w: 1728, h: 1080, scale: 1.2 }, { w: 1440, h: 900 });
  assert.equal(f.length, 1);
});
