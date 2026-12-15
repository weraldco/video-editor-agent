import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import "../kit/lib/camera.js";
import type { CameraKey } from "../src/lib/zoomplan.ts";
import type { Timeline } from "../src/lib/timeline.ts";

/** The fixture's new project must be visible while the narration says it appears. */
export function assertReferenceResultFramed(dir: string): void {
  const timeline = JSON.parse(readFileSync(join(dir, "assets/vo/timeline.json"), "utf8")) as Timeline;
  const scene = timeline.scenes[1];
  const anchor = scene.words.find(w => w.text === "appears")!;
  const html = readFileSync(join(dir, "compositions/02-create.html"), "utf8");
  const offset = Number(html.match(/data-media-start="([\d.]+)"/)![1]);
  const takeTime = anchor.start - scene.window.start + offset;
  const plan = JSON.parse(readFileSync(join(dir, "assets/ui/sample/zoomplan.json"), "utf8"));
  const key = plan.camera.filter((k: CameraKey) => k.t + k.dur <= takeTime).at(-1);
  const stage = { w: plan.viewport.w * plan.stage.scale, h: plan.viewport.h * plan.stage.scale, scale: plan.stage.scale };
  const { cameraTransform } = (globalThis as any).DemoReel;
  const tr = cameraTransform(key, stage, plan.viewport);
  // Independently derived from sample-app's CSS: 32 px main inset, 320 px list rows,
  // the second row centred at about y=250. The name is near its row's left edge.
  const name = { x: 64, y: 250 };
  const x = (1920 - stage.w) / 2 + tr.x + tr.scale * name.x * stage.scale;
  const y = (1080 - stage.h) / 2 + tr.y + tr.scale * name.y * stage.scale;
  assert.ok(x >= 96 && x <= 1824 && y >= 96 && y <= 884,
    `created project name is outside the readable stage at 'appears': (${x.toFixed(1)}, ${y.toFixed(1)})`);
  assert.ok(15 * stage.scale * key.zoom >= 26, "result text meets the 26 px floor");
}
