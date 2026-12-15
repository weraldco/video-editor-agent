# QA and delivery

Run `demoreel check <name> --json`, fix errors and review warnings. It appends REVIEW.md. Root/scene/VO timing, readability, caption overlap and remote assets are checked when inputs exist. Still stretches and loudness need --render; source checks alone do not verify the mix.

In the film directory, use the pinned local HyperFrames executable with telemetry and skill installation disabled. Check `snapshot --help` for installed syntax. Snapshot each scene midpoint and both sides of transitions; view every image for real UI, readable copy, clipping, cursor, safe captions and contrast. The [upstream review](../../vendor/hyperframes/references/review.md) adds craft guidance.

Use `demoreel preview <name>` for user review. Render after approval or an explicit file/no-stops/acceptance request. Verify dimensions, fps, duration and audio with ffprobe, then `demoreel check <name> --render <file>`. Target −16 to −14 LUFS, true peak ≤ −1 dBTP. Report exact paths and checks, including skipped listening or manual review. Frame reproducibility requires decoded-frame comparison of two renders.
