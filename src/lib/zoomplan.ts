// Camera and cursor plans derived from a capture's event log. Pure and deterministic: the same log
// and options always give the same keys. Coordinates are viewport CSS px; times are seconds.
import type { Box, CaptureEvent, EventLog, Point } from "./types.ts";

export interface CameraKey {
  /** Start of a `dur`-long move to focus point (x, y) at `zoom` (1 = whole stage). */
  t: number;
  dur: number;
  x: number;
  y: number;
  zoom: number;
  ease: string;
  /** True when UI text reaches the minimum on-screen size at this zoom. */
  readable: boolean;
}

export interface CursorKey {
  t: number;
  dur: number;
  x: number;
  y: number;
  action: "show" | "move" | "down" | "up" | "hide";
}

export interface CameraOpts {
  frame: { w: number; h: number };
  /** Frame pixels around the stage at zoom 1. */
  stagePad: number;
  maxZoom: number;
  /** Typical UI text size in viewport CSS px. */
  textPx: number;
  /** Smallest text size, in frame px, that reads comfortably. */
  minTextPx: number;
  /** Camera move duration. */
  move: number;
  /** The move lands this long before the first event of a shot. */
  lead: number;
  /** Zoom back out after this long without events. */
  idleOut: number;
  /** Events closer than this join the same shot. */
  mergeGap: number;
  /** Largest share of the stage a shot's box may fill. */
  fit: number;
}

export function defaultCameraOpts(frame: { w: number; h: number }): CameraOpts {
  return { frame, stagePad: 96, maxZoom: 2, textPx: 14, minTextPx: 26, move: 0.5, lead: 0.1, idleOut: 2.5, mergeGap: 1.2, fit: 0.9 };
}

/** Frame px per viewport CSS px at zoom 1. */
export function stageScale(log: EventLog, o: CameraOpts): number {
  return (o.frame.w - 2 * o.stagePad) / log.viewport.w;
}

/** The zoom at which `textPx` text is `minTextPx` tall on the frame. */
export function readableZoom(log: EventLog, o: CameraOpts): number {
  return o.minTextPx / (o.textPx * stageScale(log, o));
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const POINT_BOX = 40;

function focusBox(e: CaptureEvent): Box | null {
  if (e.box && e.box.w > 0 && e.box.h > 0) return e.box;
  if (e.point) return { x: e.point.x - POINT_BOX / 2, y: e.point.y - POINT_BOX / 2, w: POINT_BOX, h: POINT_BOX };
  return null;
}

function union(a: Box, b: Box): Box {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

const FOCUS = new Set(["click", "type", "hover"]);
const BARRIER = new Set(["goto", "scroll"]); // the whole view changes: show all of it

interface Shot {
  start: number;
  end: number;
  box: Box;
  zoom: number;
}

export function planCamera(log: EventLog, o: CameraOpts): CameraKey[] {
  const readable = readableZoom(log, o);
  const fitZoom = (b: Box) => o.fit * Math.min(log.viewport.w / b.w, log.viewport.h / b.h);
  const zoomFor = (b: Box) => Math.max(1, Math.min(o.maxZoom, fitZoom(b), Math.max(1, readable)));

  // 1. Group events into shots, separated by barriers.
  type Item = { kind: "shot"; shot: Shot } | { kind: "barrier"; t: number };
  const items: Item[] = [];
  let current: Shot | null = null;
  const close = () => {
    if (current) items.push({ kind: "shot", shot: current });
    current = null;
  };
  for (const e of [...log.events].sort((a, b) => a.t - b.t)) {
    const end = Math.max(e.t, e.end ?? e.t);
    if (BARRIER.has(e.type)) {
      close();
      items.push({ kind: "barrier", t: e.t });
      continue;
    }
    const b = FOCUS.has(e.type) ? focusBox(e) : null;
    if (!b) {
      if (current) current.end = Math.max(current.end, end); // a key press keeps the shot alive
      continue;
    }
    if (current && e.t - current.end < o.mergeGap) {
      const u = union(current.box, b);
      if (fitZoom(u) >= current.zoom) {
        current.box = u;
        current.end = Math.max(current.end, end);
        continue;
      }
    }
    close();
    current = { start: e.t, end, box: b, zoom: zoomFor(b) };
  }
  close();

  // 2. Lay the moves out in time; a move never starts before the previous one ends.
  const home = { x: log.viewport.w / 2, y: log.viewport.h / 2 };
  const keys: CameraKey[] = [{ t: 0, dur: 0, ...home, zoom: 1, ease: "none", readable: 1 >= readable }];
  let free = 0;
  let zoomed: Shot | null = null;
  const push = (t: number, dur: number, at: Point, zoom: number, ease: string) => {
    const start = r3(Math.max(free, t));
    const d = r3(Math.max(0, dur));
    keys.push({ t: start, dur: d, x: r3(at.x), y: r3(at.y), zoom: r3(zoom), ease, readable: zoom >= readable });
    free = r3(start + d);
  };
  const zoomOut = (t: number, dur = o.move) => {
    push(t, dur, home, 1, "power2.inOut");
    zoomed = null;
  };

  for (const item of items) {
    if (item.kind === "barrier") {
      if (zoomed) {
        const idleAt = (zoomed as Shot).end + o.idleOut;
        const start = Math.max(free, Math.min(idleAt, item.t - o.move));
        zoomOut(start, Math.min(o.move, item.t - start));
      }
      continue;
    }
    const { shot } = item;
    const moveAt = shot.start - o.lead - o.move;
    if (zoomed) {
      const idleAt = (zoomed as Shot).end + o.idleOut;
      if (moveAt > idleAt + o.move) zoomOut(idleAt);
    }
    const focus = { x: shot.box.x + shot.box.w / 2, y: shot.box.y + shot.box.h / 2 };
    push(moveAt, o.move, focus, shot.zoom, "power3.inOut");
    zoomed = shot;
  }
  if (zoomed) {
    const idleAt = (zoomed as Shot).end + o.idleOut;
    if (idleAt < log.duration) zoomOut(idleAt);
  }
  return keys;
}

const POINTER = new Set(["click", "hover"]);

/** Cursor keys: glide to each target, press on the click, hide while typing. */
export function planCursor(log: EventLog, o: { arrive: number; pressLead: number; press: number } = { arrive: 0.45, pressLead: 0.08, press: 0.1 }): CursorKey[] {
  const keys: CursorKey[] = [];
  let free = 0;
  let at: Point | null = null;
  let visible = false;
  const push = (action: CursorKey["action"], t: number, dur: number, p: Point) => {
    const start = r3(Math.max(free, t));
    const d = r3(Math.max(0, dur));
    keys.push({ t: start, dur: d, x: r3(p.x), y: r3(p.y), action });
    free = r3(start + d);
    at = p;
  };
  const SHOW = 0.15;

  for (const e of [...log.events].sort((a, b) => a.t - b.t)) {
    const b = focusBox(e);
    const target = b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : null;
    if (POINTER.has(e.type) && target) {
      const hit = e.type === "click" ? e.t - o.pressLead : e.t;
      if (!visible) {
        const from = { x: Math.min(log.viewport.w - 1, target.x + 160), y: Math.min(log.viewport.h - 1, target.y + 120) };
        push("show", hit - o.arrive - SHOW, SHOW, from);
        visible = true;
      }
      const moveStart = Math.max(free, hit - o.arrive);
      push("move", moveStart, hit - moveStart, target);
      if (e.type === "click") {
        push("down", hit, o.press, target);
        push("up", hit + o.press, o.press, target);
      }
    } else if (e.type === "type" && visible) {
      push("hide", e.t, SHOW, at ?? target ?? { x: 0, y: 0 });
      visible = false;
      push("show", Math.max(e.end ?? e.t, free), SHOW, at ?? target ?? { x: 0, y: 0 });
      visible = true;
    }
  }
  return keys;
}
