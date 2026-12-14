import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { serveStatic } from "../src/lib/serve.ts";
import { repoRoot } from "../src/lib/paths.ts";
import type { EventLog } from "../src/lib/types.ts";
import { cli, flowFor, freshHome, pixel, pixelSeries, probe, slow } from "./helpers.ts";

let server: { url: string; close(): Promise<void> } | undefined;
let home = "";
let SAMPLE = "";

before(async () => {
  if (slow.skip) return;
  home = freshHome();
  server = await serveStatic(join(repoRoot(), "fixtures/sample-app"));
  SAMPLE = flowFor(server.url);
  for (const name of ["t1", "t2", "t3", "t4", "t5"]) assert.equal((await cli(["new", name, "--kind", "demo"])).code, 0);
});
after(async () => server?.close());

const ui = (name: string, flowId = "sample") => join(home, "videos", name, "assets/ui", flowId);
const readLog = (name: string): EventLog => JSON.parse(readFileSync(join(ui(name), "events.json"), "utf8"));

test("dry run passes on the sample flow", slow, async () => {
  const r = await cli(["capture", "web", "t1", "--flow", SAMPLE, "--dry-run"]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /✓/);
  assert.equal(existsSync(join(ui("t1"), "take.mp4")), false, "dry run records nothing");
});

test("missing locator error names step", slow, async () => {
  const flow = flowFor(server!.url, "sample", (y) => y.replace(`click: { role: button, name: "New project" }`, `click: "Does not exist"`));
  const r = await cli(["capture", "web", "t1", "--flow", flow, "--dry-run"]);
  assert.equal(r.code, 1);
  assert.match(r.err, /step 3 \(click\): no element matches/);
});

test("capture writes a 2x take, step stills and events", slow, async () => {
  const r = await cli(["capture", "web", "t2", "--flow", SAMPLE]);
  assert.equal(r.code, 0, r.err);
  const take = await probe(join(ui("t2"), "take.mp4"));
  assert.equal(take.width, 2880);
  assert.equal(take.height, 1800);
  assert.equal(take.avg_frame_rate, "60/1");
  const stills = readdirSync(ui("t2")).filter((f) => /^step-\d\d\.png$/.test(f));
  assert.equal(stills.length, 9);

  const log = readLog("t2");
  assert.deepEqual(log.viewport, { w: 1440, h: 900, scale: 2 });
  assert.ok(Math.abs(log.duration - take.duration) < 0.1, `log ${log.duration} vs take ${take.duration}`);
  const clicks = log.events.filter((e) => e.type === "click");
  assert.equal(clicks.length, 1);
  for (const e of log.events) {
    assert.ok(e.t >= 0 && e.t <= log.duration, `t=${e.t}`);
    if (e.point && e.box) {
      assert.ok(e.point.x >= e.box.x && e.point.x <= e.box.x + e.box.w);
      assert.ok(e.point.y >= e.box.y && e.point.y <= e.box.y + e.box.h);
    }
  }
  assert.equal(clicks[0].scene, "01-create");
  assert.equal(log.events.find((e) => e.type === "scroll")?.scene, "02-activity");
  const typed = log.events.find((e) => e.type === "type");
  assert.equal(typed?.text, "Launch week");
  assert.ok(typed!.end! > typed!.t);
});

test("delayed button is clicked", slow, async () => {
  const log = readLog("t2");
  const goto = log.events.find((e) => e.type === "goto")!;
  const click = log.events.find((e) => e.type === "click")!;
  assert.ok(click.t - goto.t >= 1.0, `click ${click.t} goto ${goto.t}`);
});

test("click time matches the first frame that shows it (±1 frame)", slow, async () => {
  // The click opens a dialog whose backdrop darkens the blank page at (1200, 700) CSS px.
  const log = readLog("t2");
  const click = log.events.find((e) => e.type === "click")!;
  const fps = log.fps;
  const startFrame = Math.max(0, Math.floor(click.t * fps) - 15);
  const series = await pixelSeries(join(ui("t2"), "take.mp4"), 2400, 1400, startFrame / fps, 0.6);
  const changed = series.findIndex(([r, g, b]) => r + g + b < 3 * 235);
  assert.ok(changed > 0, "backdrop never appeared");
  const shownAt = (startFrame + changed) / fps;
  assert.ok(Math.abs(shownAt - click.t) <= 1 / fps + 0.001, `click logged ${click.t}s, first shown ${shownAt.toFixed(3)}s`);
});

test("clean selectors are hidden in stills", slow, async () => {
  // #cookie-banner is fixed to the bottom 60 CSS px; hidden, that strip shows the white page.
  assert.deepEqual(await pixel(join(ui("t2"), "step-01.png"), 1440, (900 - 30) * 2), [255, 255, 255]);
});

test("capture refuses to overwrite without --force", slow, async () => {
  assert.equal((await cli(["capture", "web", "t3", "--flow", SAMPLE])).code, 0);
  const again = await cli(["capture", "web", "t3", "--flow", SAMPLE]);
  assert.equal(again.code, 1);
  assert.match(again.err, /--force/);
  assert.equal((await cli(["capture", "web", "t3", "--flow", SAMPLE, "--force"])).code, 0);
  assert.ok(existsSync(join(ui("t3"), "take.prev.mp4")));
  assert.ok(existsSync(join(ui("t3"), "take.mp4")));
});

test("mobile-web device emulation", slow, async () => {
  const r = await cli(["capture", "web", "t4", "--flow", SAMPLE, "--device", "iPhone 15"]);
  assert.equal(r.code, 0, r.err);
  const take = await probe(join(ui("t4"), "take.mp4"));
  assert.equal(take.width, 1178); // 393 CSS px × 3 = 1179, cropped to even for H.264 4:2:0
  assert.equal(readLog("t4").viewport.scale, 3);
});

test("unknown device is a usage error", slow, async () => {
  assert.equal((await cli(["capture", "web", "t5", "--flow", SAMPLE, "--device", "Nokia 3310", "--dry-run"])).code, 2);
});
