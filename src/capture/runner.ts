import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { type BrowserContextOptions, type Locator as PwLocator, type Page, chromium, devices } from "playwright";
import { UsageError } from "../lib/args.ts";
import { EventRecorder } from "../lib/events.ts";
import { type Flow, type Locator, type Step, toLocatorObject } from "../lib/flow.ts";
import type { Box, CaptureEvent, EventLog } from "../lib/types.ts";
import { type TakeHandle, startTake } from "./record.ts";

export interface CaptureResult {
  dir: string;
  take?: string;
  steps: string[];
  events?: string;
  dryRun: boolean;
}

export interface RunFlowOptions {
  baseDir: string;
  outDir: string;
  dryRun: boolean;
  device?: string;
  fps: number;
}

/** A flow step failed; `steps` holds the ✓/✗ lines up to the failure. */
export class CaptureError extends Error {
  readonly steps: string[];
  constructor(message: string, steps: string[]) {
    super(message);
    this.steps = steps;
  }
}

const FIND_TIMEOUT_MS = 10_000;

type Device = (typeof devices)[string];

export function resolveDevice(name?: string): Device | undefined {
  if (!name) return undefined;
  const device = devices[name];
  if (!device) throw new UsageError(`Unknown device "${name}". Use a Playwright device name such as "iPhone 15", "Pixel 7" or "iPad Pro 11".`);
  return device;
}

export function describeLocator(loc: Locator): string {
  if (typeof loc === "string") return JSON.stringify(loc);
  return `{ ${Object.entries(loc).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(", ")} }`;
}

function locate(page: Page, loc: Locator): PwLocator {
  const o = toLocatorObject(loc);
  if ("role" in o) return page.getByRole(o.role as Parameters<Page["getByRole"]>[0], o.name ? { name: o.name } : undefined);
  if ("label" in o) return page.getByLabel(o.label);
  if ("text" in o) return page.getByText(o.text);
  if ("css" in o) return page.locator(o.css);
  return page.getByTestId(o.testId);
}

async function find(page: Page, loc: Locator, label: string): Promise<PwLocator> {
  const l = locate(page, loc).first();
  try {
    await l.waitFor({ state: "visible", timeout: FIND_TIMEOUT_MS });
  } catch {
    throw new Error(`${label}: no element matches ${describeLocator(loc)}`);
  }
  return l;
}

async function boxOf(l: PwLocator): Promise<{ box?: Box; point?: { x: number; y: number } }> {
  const b = await l.boundingBox();
  if (!b) return {};
  const r = (n: number) => Math.round(n * 10) / 10;
  return { box: { x: r(b.x), y: r(b.y), w: r(b.width), h: r(b.height) }, point: { x: r(b.x + b.width / 2), y: r(b.y + b.height / 2) } };
}

/** Injected into every document: hide the real cursor and `clean` selectors, stamp input times. */
function initScript({ css }: { css: string }): void {
  const add = () => {
    if (document.getElementById("__demoreel_css")) return;
    const style = document.createElement("style");
    style.id = "__demoreel_css";
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", add, { once: true });
  else add();
  const stamp = () => {
    (window as unknown as { __drT?: number }).__drT = Date.now();
  };
  window.addEventListener("pointerdown", stamp, true);
  window.addEventListener("keydown", stamp, true);
}

async function smoothScroll(l: PwLocator, ms: number): Promise<void> {
  await l.evaluate(async (el, duration) => {
    const root = (document.scrollingElement || document.documentElement) as HTMLElement;
    let c = el.parentElement;
    while (c && c !== document.body && !(c.scrollHeight > c.clientHeight && /(auto|scroll)/.test(getComputedStyle(c).overflowY))) c = c.parentElement;
    const box = c && c !== document.body ? c : root;
    const viewTop = box === root ? 0 : box.getBoundingClientRect().top;
    const viewH = box === root ? innerHeight : box.clientHeight;
    const from = box.scrollTop;
    const to = Math.max(0, Math.min(box.scrollHeight - box.clientHeight, from + el.getBoundingClientRect().top - viewTop - viewH * 0.2));
    const prev = box.style.scrollBehavior;
    box.style.scrollBehavior = "auto";
    if (duration <= 0) {
      box.scrollTop = to;
    } else {
      const start = performance.now();
      await new Promise<void>((done) => {
        const tick = (now: number) => {
          const p = Math.min(1, (now - start) / duration);
          const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
          box.scrollTop = from + (to - from) * e;
          if (p < 1) requestAnimationFrame(tick);
          else done();
        };
        requestAnimationFrame(tick);
      });
    }
    box.style.scrollBehavior = prev;
  }, ms);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ACTIONS = new Set(["goto", "click", "type", "press", "scroll", "hover"]);

export async function runFlow(flow: Flow, o: RunFlowOptions): Promise<CaptureResult> {
  const device = resolveDevice(o.device);
  const width = device ? device.viewport.width : flow.viewport.width;
  const height = device ? device.viewport.height : flow.viewport.height;
  const scale = device ? device.deviceScaleFactor : flow.viewport.scale;

  const context: BrowserContextOptions = device
    ? { ...device, deviceScaleFactor: scale }
    : { viewport: { width, height }, deviceScaleFactor: scale };
  if (flow.auth) {
    const authPath = isAbsolute(flow.auth) ? flow.auth : resolve(o.baseDir, flow.auth);
    if (!existsSync(authPath)) throw new Error(`auth file ${flow.auth} not found; sign in first with: demoreel login <name> --url ${flow.app}`);
    context.storageState = authPath;
  }

  const css = ["* { cursor: none !important; }", ...flow.clean.map((s) => `${s} { visibility: hidden !important; }`)].join("\n");
  const browser = await chromium.launch({ headless: true, args: [`--force-device-scale-factor=${scale}`] });
  const steps: string[] = [];
  let take: TakeHandle | undefined;
  try {
    const ctx = await browser.newContext(context);
    await ctx.addInitScript(initScript, { css });
    const page = await ctx.newPage();
    if (!o.dryRun) await mkdir(o.outDir, { recursive: true });

    const recorder = new EventRecorder({ w: width, h: height, scale }, o.fps);
    const startMs = Date.now();
    if (!o.dryRun) take = await startTake(page, join(o.outDir, "take.mp4"), o.fps);
    const tOf = (ms: number) => Math.round((take ? take.at(ms) : (ms - startMs) / 1000) * 1000) / 1000;
    const wait = (s: number) => (o.dryRun ? Promise.resolve() : sleep(s * 1000));
    const ctxStep: StepContext = { add: (e) => recorder.add(e), tOf, wait, recorder, dryRun: o.dryRun };

    for (const [i, step] of flow.steps.entries()) {
      const n = i + 1;
      const key = Object.keys(step)[0];
      const label = `step ${n} (${key})`;
      try {
        await runStep(page, step, label, flow, ctxStep);
        if (ACTIONS.has(key)) await wait(flow.holdAfter);
        if (!o.dryRun) await page.screenshot({ path: join(o.outDir, `step-${String(n).padStart(2, "0")}.png`) });
        steps.push(`✓ ${label}`);
      } catch (error) {
        const text = (error as Error).message;
        const message = text.startsWith(label) ? text : `${label}: ${text.split("\n")[0]}`;
        steps.push(`✗ ${message}`);
        throw new CaptureError(message, steps);
      }
    }

    if (!take) return { dir: o.outDir, steps, dryRun: true };
    const { path, duration } = await take.stop();
    take = undefined;
    const log: EventLog = recorder.finish(duration);
    const events = join(o.outDir, "events.json");
    await writeFile(events, `${JSON.stringify(log, null, 2)}\n`);
    return { dir: o.outDir, take: path, steps, events, dryRun: false };
  } finally {
    if (take) await take.abort();
    await browser.close();
  }
}

interface StepContext {
  add(e: Omit<CaptureEvent, "scene">): void;
  tOf(ms: number): number;
  wait(seconds: number): Promise<unknown>;
  recorder: EventRecorder;
  dryRun: boolean;
}

async function runStep(page: Page, step: Step, label: string, flow: Flow, c: StepContext): Promise<void> {
  if ("goto" in step) {
    const ms = Date.now();
    await page.goto(new URL(step.goto, flow.app).href, { waitUntil: "load" });
    c.add({ t: c.tOf(ms), type: "goto", url: step.goto });
  } else if ("hold" in step) {
    await c.wait(step.hold);
  } else if ("mark" in step) {
    c.recorder.mark(step.mark);
  } else if ("click" in step) {
    const l = await find(page, step.click, label);
    const geo = await boxOf(l);
    await page.evaluate(() => void ((window as unknown as { __drT?: number }).__drT = undefined));
    const before = Date.now();
    await l.click();
    const stamped = await page.evaluate(() => (window as unknown as { __drT?: number }).__drT).catch(() => undefined);
    c.add({ t: c.tOf(stamped ?? before), type: "click", label: describeLocator(step.click), ...geo });
  } else if ("type" in step) {
    const { text, cps = 14, ...loc } = step.type;
    const target = loc as Locator;
    const l = await find(page, target, label);
    const geo = await boxOf(l);
    const start = Date.now();
    await l.click();
    await l.pressSequentially(text, { delay: c.dryRun ? 0 : 1000 / cps });
    c.add({ t: c.tOf(start), end: c.tOf(Date.now()), type: "type", label: describeLocator(target), text, ...geo });
  } else if ("press" in step) {
    const ms = Date.now();
    await page.keyboard.press(step.press);
    c.add({ t: c.tOf(ms), type: "press", label: step.press });
  } else if ("waitFor" in step) {
    await find(page, step.waitFor, label);
  } else if ("scroll" in step) {
    const l = await find(page, step.scroll.to, label);
    const start = Date.now();
    await smoothScroll(l, c.dryRun ? 0 : (step.scroll.duration ?? 0.8) * 1000);
    c.add({ t: c.tOf(start), end: c.tOf(Date.now()), type: "scroll", label: describeLocator(step.scroll.to), ...(await boxOf(l)) });
  } else if ("hover" in step) {
    const l = await find(page, step.hover, label);
    const geo = await boxOf(l);
    const ms = Date.now();
    await l.hover();
    c.add({ t: c.tOf(ms), type: "hover", label: describeLocator(step.hover), ...geo });
  }
}
