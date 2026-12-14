// High-resolution take recording, per docs/spikes/S1-capture.md:
// CDP Page.startScreencast in a browser launched with --force-device-scale-factor,
// frames timestamped by Chrome, resampled to constant frame rate and encoded as H.264.
import { mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { CDPSession, Page } from "playwright";
import { run } from "../lib/run.ts";

/** Added to an event's epoch time so it lands on the first frame that shows it (S1, re-measured for the CFR resampler in Task 8). */
export const EVENT_CORRECTION_MS = 42;

interface Frame {
  file: string;
  ts: number; // epoch seconds, from Chrome
}

export interface TakeHandle {
  /** Epoch seconds of the first frame: time zero of the take. */
  t0: number;
  /** Seconds from the take start for an epoch-ms event time. */
  at(epochMs: number): number;
  stop(): Promise<{ path: string; duration: number }>;
  /** Stop without encoding and delete the frames (a failed flow). */
  abort(): Promise<void>;
}

export async function startTake(page: Page, outPath: string, fps: number): Promise<TakeHandle> {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("page has no fixed viewport");
  const scale = await page.evaluate(() => window.devicePixelRatio);
  const framesDir = join(dirname(outPath), ".frames");
  await rm(framesDir, { recursive: true, force: true });
  await mkdir(framesDir, { recursive: true });

  const cdp: CDPSession = await page.context().newCDPSession(page);
  const frames: Frame[] = [];
  const writes: Promise<void>[] = [];
  let first: (ts: number) => void = () => {};
  const firstFrame = new Promise<number>((resolve) => (first = resolve));

  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    const ts = metadata.timestamp ?? Date.now() / 1000;
    const file = `f${String(frames.length).padStart(6, "0")}.jpg`;
    frames.push({ file, ts });
    writes.push(writeFile(join(framesDir, file), Buffer.from(data, "base64")));
    if (frames.length === 1) first(ts);
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });

  const startedAt = Date.now() / 1000;
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 100,
    everyNthFrame: 1,
    maxWidth: Math.round(viewport.width * scale),
    maxHeight: Math.round(viewport.height * scale),
  });
  // Chrome sends a frame on start; nudge a repaint in case the page is idle.
  await page.evaluate(() => document.documentElement.getBoundingClientRect()).catch(() => {});
  const t0 = await Promise.race([firstFrame, new Promise<number>((r) => setTimeout(() => r(startedAt), 3000))]);

  return {
    t0,
    at: (epochMs) => Math.max(0, (epochMs + EVENT_CORRECTION_MS) / 1000 - t0),
    async abort() {
      await cdp.send("Page.stopScreencast").catch(() => {});
      await cdp.detach().catch(() => {});
      await Promise.allSettled(writes);
      await rm(framesDir, { recursive: true, force: true });
    },
    async stop() {
      const stopAt = Date.now() / 1000;
      await cdp.send("Page.stopScreencast").catch(() => {});
      await cdp.detach().catch(() => {});
      await Promise.all(writes);
      if (!frames.length) throw new Error("screencast produced no frames");

      // Resample to constant frame rate ourselves: output frame k shows the latest screencast frame
      // at or before t0 + k/fps. (The concat demuxer snaps image timestamps to 1/25 s, which is
      // coarser than a 60 fps frame, so we link a numbered sequence and encode it at a fixed rate.)
      const sorted = [...frames].sort((a, b) => a.ts - b.ts);
      const end = Math.max(stopAt, sorted[sorted.length - 1].ts);
      const count = Math.max(1, Math.round((end - sorted[0].ts) * fps));
      let src = 0;
      for (let k = 0; k < count; k++) {
        const t = sorted[0].ts + k / fps + 1e-6;
        while (src + 1 < sorted.length && sorted[src + 1].ts <= t) src++;
        await symlink(sorted[src].file, join(framesDir, `c${String(k).padStart(7, "0")}.jpg`));
      }

      const r = await run("ffmpeg", [
        "-y", "-v", "error",
        "-framerate", String(fps), "-i", join(framesDir, "c%07d.jpg"),
        "-vf", "crop=trunc(iw/2)*2:trunc(ih/2)*2",
        "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", "-r", String(fps),
        "-movflags", "+faststart",
        outPath,
      ]);
      if (!process.env.DEMOREEL_KEEP_FRAMES) await rm(framesDir, { recursive: true, force: true });
      if (r.code !== 0) throw new Error(`ffmpeg failed to encode the take: ${r.stderr.trim()}`);
      return { path: outPath, duration: Math.round((count / fps) * 1000) / 1000 };
    },
  };
}
