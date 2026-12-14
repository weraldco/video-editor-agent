# S3 — render cost on this machine (findings)

Date: 2026-12-14 · HyperFrames 0.10.43 · macOS arm64, 8 cores, 16 GB · Spike project: `spikes/s3/` (throwaway).

Composition: 20 s, 1920×1080, rendered at 60 fps (1200 frames). The S1 2880×1800 take on a stage, a GSAP camera (scale 1 → 1.8 → 1 with translation, twice), a cursor with press, four caption clips. GSAP vendored locally (`lib/gsap.min.js`). `hyperframes check`: 0 errors (warnings: one dense-timeline lint, camera `container_overflow` — expected for a zoomed camera inside a clipped stage).

| Render | Wall time | Peak memory of render processes* | Output |
| --- | --- | --- | --- |
| `--quality draft` (first run, cold caches) | 70 s | — | 1.4 MB |
| `--quality looks` (CRF 16) run A | 37 s | — | 1.6 MB |
| `--quality looks` run B | 38 s | — | 1.6 MB, identical bytes |
| `looks --workers auto` | 37 s | ≈ 2.8 GB | |
| `looks --workers 4` | 35 s | ≈ 2.6 GB | |

\* Sampled sum of Chrome/Node/FFmpeg RSS during the render minus an idle baseline of ≈ 3.4 GB from other processes on the machine.

All renders used `--fps 60 --video-frame-format png` (PNG frame extraction is the CLI's recommendation for UI recordings). Output: 1920×1080, yuv420p, 60/1.

Determinism: `ffmpeg -f framemd5` of runs A and B match on all 1200 frames.

WORKERS: 4
DETERMINISTIC: yes

## Consequences for the build

- `demoreel render` passes `--workers 4 --video-frame-format png` and the project fps; ~1.9 s of wall time per second of 60 fps output; memory is far below the 12 GB ceiling.
- The `hyperframes init` starter loads GSAP from a CDN — `demoreel new` must replace that `<script>` with the local `lib/gsap.min.js` (Global Constraint: no CDN).
- Text stays crisp at 1.8× zoom on the 2× take. The spike's unclamped zoom toward a point near the top-left slid the stage off-frame and exposed the backdrop — confirms the Task 14 `cameraTransform` clamp is required, not optional.
- Consider `--chroma-subsampling 444` for thin coloured UI text (left to Task 15 as an option; default stays 420 for compatibility).
