// demoreel's own checks, on top of `hyperframes check`: the voice timeline against the root, camera
// readability, captions over the action, remote assets, loudness and frozen stretches in a render.
import "../../kit/lib/camera.js";
import { durationOf, run } from "../lib/run.ts";
import { clipsInHtml, retimePlan, type Timeline } from "../lib/timeline.ts";
import type { Box, CaptureEvent } from "../lib/types.ts";
import type { CameraKey } from "../lib/zoomplan.ts";

export interface Finding {
  level: "error" | "warn";
  check: string;
  message: string;
  /** Film (or take) seconds the finding points at. */
  at?: number;
}

type Transform = { scale: number; x: number; y: number };
const { cameraTransform } = (globalThis as unknown as {
  DemoReel: { cameraTransform(k: CameraKey, s: { w: number; h: number; scale: number }, v: { w: number; h: number }): Transform };
}).DemoReel;

const EPS = 0.001;

/** The root composition's data-duration: the first composition element that is not a scene host. */
export function rootDuration(html: string): number | null {
  for (const [tag] of html.matchAll(/<[a-z][^>]*\sdata-composition-id="[^"]*"[^>]*>/gi)) {
    if (/\sdata-composition-src=/.test(tag)) continue;
    const d = tag.match(/\sdata-duration="([^"]*)"/)?.[1];
    return d === undefined ? null : Number(d);
  }
  return null;
}

export function durationMismatch(rootHtml: string, t: Timeline): Finding[] {
  const d = rootDuration(rootHtml);
  if (d === null || !Number.isFinite(d)) return [{ level: "error", check: "duration", message: "index.html has no root data-duration" }];
  if (Math.abs(d - t.total) <= EPS) return [];
  return [{ level: "error", check: "duration", message: `root data-duration is ${d} s but the voice timeline is ${t.total} s; set it to ${t.total}` }];
}

export function pendingEdits(rootHtml: string, t: Timeline): Finding[] {
  try {
    const plan = retimePlan(t, clipsInHtml(rootHtml));
    if (!plan.length) return [];
    return [{ level: "error", check: "retime", message: `${plan.length} edit(s) pending: scene hosts or voice clips do not match assets/vo/timeline.json; apply assets/vo/retime.plan.json` }];
  } catch (error) {
    return [{ level: "error", check: "retime", message: `the scenes cannot be retimed to the voice: ${(error as Error).message}` }];
  }
}

export function unreadableShots(camera: CameraKey[]): Finding[] {
  return camera
    .filter((k) => k.zoom > 1 && !k.readable)
    .map((k) => ({ level: "warn" as const, check: "readability", at: k.t, message: `the zoom at ${k.t} s (${k.zoom}×) cannot make small UI text readable; frame a smaller area or capture at a larger text size` }));
}

/** The camera's target state at time t: the latest key started at or before t. */
function cameraAt(camera: CameraKey[], t: number): CameraKey | undefined {
  let current: CameraKey | undefined;
  for (const k of camera) if (k.t <= t) current = k;
  return current;
}

const intersects = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function captionOverlaps(
  camera: CameraKey[],
  events: CaptureEvent[],
  band: Box,
  frame: { w: number; h: number },
  stage: { w: number; h: number; scale: number },
  viewport: { w: number; h: number },
): Finding[] {
  const left = (frame.w - stage.w) / 2;
  const top = (frame.h - stage.h) / 2;
  const findings: Finding[] = [];
  for (const e of events) {
    if (!e.box || !["click", "type", "hover"].includes(e.type)) continue;
    const key = cameraAt(camera, e.t);
    const tr = key ? cameraTransform(key, stage, viewport) : { scale: 1, x: 0, y: 0 };
    const onFrame: Box = {
      x: left + tr.x + tr.scale * e.box.x * stage.scale,
      y: top + tr.y + tr.scale * e.box.y * stage.scale,
      w: tr.scale * e.box.w * stage.scale,
      h: tr.scale * e.box.h * stage.scale,
    };
    if (intersects(onFrame, band)) {
      findings.push({ level: "warn", check: "captions", at: e.t, message: `the ${e.type}${e.label ? ` on ${e.label}` : ""} at ${e.t} s sits under the captions; move the captions up for that line or frame the shot higher` });
    }
  }
  return findings;
}

const REMOTE = [/(?<![\w-])(?:src|href|poster)\s*=\s*["']\s*((?:https?:)?\/\/[^"']*)/gi, /url\(\s*["']?\s*((?:https?:)?\/\/[^"')\s]*)/gi];

export function remoteAssets(html: string): Finding[] {
  const findings: Finding[] = [];
  for (const pattern of REMOTE) {
    for (const m of html.matchAll(pattern)) {
      findings.push({ level: "error", check: "remote-asset", message: `remote asset ${m[1]}: download it into assets/ (renders must not depend on the network)` });
    }
  }
  return findings;
}

export function loudnessIssues(m: { lufs: number; truePeak: number }): Finding[] {
  const findings: Finding[] = [];
  if (m.truePeak > -1) findings.push({ level: "error", check: "loudness", message: `true peak ${m.truePeak} dBTP is above −1 dBTP; lower the music or voice` });
  if (m.lufs < -16 || m.lufs > -14) findings.push({ level: "warn", check: "loudness", message: `integrated loudness ${m.lufs} LUFS is outside −16…−14 LUFS (web delivery)` });
  return findings;
}

/** Stretches where the picture holds still for `min` s or more, except a hold that runs into the end card. */
export async function freezeStretches(render: string, o: { min: number; ignoreTail: number } = { min: 3, ignoreTail: 2.5 }): Promise<Finding[]> {
  const r = await run("ffmpeg", ["-hide_banner", "-nostats", "-i", render, "-map", "0:v:0", "-vf", `freezedetect=n=0.003:d=${o.min}`, "-f", "null", "-"]);
  if (r.code !== 0) throw new Error(`freeze detection failed: ${r.stderr.trim().split("\n").pop()}`);
  const duration = await durationOf(render);
  const starts = [...r.stderr.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...r.stderr.matchAll(/freeze_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  const findings: Finding[] = [];
  starts.forEach((start, i) => {
    const end = ends[i] ?? duration;
    if (end >= duration - o.ignoreTail) return;
    findings.push({ level: "warn", check: "freeze", at: Math.round(start * 100) / 100, message: `the picture holds still for ${(end - start).toFixed(1)} s from ${start.toFixed(1)} s; add motion or shorten the hold` });
  });
  return findings;
}
