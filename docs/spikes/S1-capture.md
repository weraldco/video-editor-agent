# S1 — high-resolution web capture (findings)

Date: 2026-12-14 · Playwright 1.66.0 · Chromium headless shell (Playwright bundled) · macOS arm64 · FFmpeg 9.0
Test page: 1440×900 viewport, 14 px text, a button pressed at t≈2 s, continuous CSS animation. Spike code: `spikes/s1/` (throwaway, gitignored).

DECISION: screencast

## Results

| Mechanism | Frames | fps | Pressed-state offset after logged click | 200% text crop |
| --- | --- | --- | --- | --- |
| Playwright `recordVideo` (size 2880×1800, DPR 2) | 2880×1800 webm | 25 | n/a (no per-frame clock) | page rendered at the wrong scale; ~270 kbps VP8 — unusable |
| CDP `Page.startScreencast`, DPR 2 context only | **1440×900** (DPR ignored) | 60 | 23–56 ms | 1× only |
| Playwright `page.screencast.start({ size: 2880×1800 })` | **1440×900** | 60 | 42 ms | 1× only |
| CDP screencast, new headless / headful Retina / Chrome stable | **1440×900** | 60 | 36–56 ms | 1× only |
| `Page.captureScreenshot` loop (with clip scale) | 1440 or 2880 | 20–30 | — | too slow for motion |
| Viewport 2880×1800 + CSS `zoom: 2` | 2880×1800 | 56 | — | **rejected**: media queries see 2880 px, layout differs from the real 1440 view |
| **CDP screencast, headless shell launched with `--force-device-scale-factor=2` + context DPR 2** | **2880×1800** | **59–60** (median gap 17 ms, max 33 ms) | **16 / 34 / 47 ms (mean ≈ 32 ms)** | **crisp** |

Pass criteria met by the chosen mechanism: full 2× resolution, crisp 14 px text at 200%, click offset within ±1 frame (±16.7 ms) of a constant 32 ms correction.

## Chosen mechanism (for Task 8 `src/capture/record.ts`)

- Launch: `chromium.launch({ args: [\`--force-device-scale-factor=${scale}\`] })` — the flag is browser-wide, so launch one browser per capture with the flow's `viewport.scale` (3 for iPhone device emulation).
- Context: `newContext({ viewport: { width, height }, deviceScaleFactor: scale, ...device })`.
- Frames: `cdp = await context.newCDPSession(page)`; `cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => { save JPEG; record metadata.timestamp (epoch seconds); cdp.send("Page.screencastFrameAck", { sessionId }) })`; start with `Page.startScreencast { format: "jpeg", quality: 100, everyNthFrame: 1, maxWidth: width*scale, maxHeight: height*scale }`; stop with `Page.stopScreencast`.
- Clock: event times come from `Date.now()` captured in the page at the action (same epoch clock as `metadata.timestamp`). `t0` = timestamp of the first frame. Event `t` = `(eventEpochMs + 32) / 1000 - t0` — the **+32 ms correction** aligns an event with the first frame that shows it.
- Assembly: sort frames by timestamp (frames can arrive out of order); concat-demuxer list with `duration = max(0.001, next.ts - ts)` (last frame 1/60 s, last file repeated); encode `ffmpeg -f concat -safe 0 -i list.txt -vf fps=60 -c:v libx264 -crf 16 -pix_fmt yuv420p take.mp4` (use the project fps in place of 60).
- Screencast frames are only emitted on change; a static page produces few frames, so the duration-based concat is what keeps timing right.
- Output size for a 1440×900 @2× take: ~230 kbps for mostly static UI at CRF 16.

## Amendment (Task 8)

- The concat demuxer snaps image timestamps to a 1/25 s grid, coarser than a 60 fps frame, and stretched an 7.27 s take to 8.0 s. `record.ts` instead resamples to CFR itself (output frame k = latest screencast frame at or before t0 + k/fps, linked as a numbered sequence) and encodes with `-framerate <fps>`.
- With that resampler the correction was re-measured on `fixtures/sample-app` (6 takes, backdrop pixel vs logged click): offsets after +32 ms were 21, 7, 4, 4, 22, 9 ms. The constant is now **+42 ms**, leaving every sample within ±12 ms (< 1 frame at 60 fps). Pinned by the slow test "click time matches the first frame that shows it (±1 frame)".
