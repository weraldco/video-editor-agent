# Third-party notices

demoreel's own code is MIT licensed (see `LICENSE`). It bundles or adapts the following.

| Component | Where | License |
| --- | --- | --- |
| HyperFrames agent skills `hyperframes`, `hyperframes-cli`, `hyperframes-registry`, `media-use` — copied unmodified from github.com/heygen-com/hyperframes at tag v0.10.43 (commit in `skills-lock.json`) | `.agents/skills/vendor/` | Apache-2.0, © HeyGen; full text in `LICENSES/Apache-2.0.txt` |
| Timeline, retime, duck-lane, audio-tag and word-timing logic, ported to TypeScript from github.com/danilocasim/video-editor (`scripts/lib/timeline.mjs`, `scripts/lib/words.mjs`, tests from `timeline.test.mjs`) at commit 600bb6e | `src/lib/timeline.ts`, `src/lib/words.ts`, `test/timeline.test.ts` | MIT, © 2026 Danilo Casim Jr. — full text in `LICENSES/MIT-danilocasim-video-editor.txt` |
| npm dependencies (HyperFrames CLI, Playwright, yaml, ElevenLabs SDK, GSAP) | `node_modules/`, installed, not vendored | their own licenses; GSAP under the GSAP Standard "no charge" license |
