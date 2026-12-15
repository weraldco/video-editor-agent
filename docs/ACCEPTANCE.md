# Phase 0–1 acceptance

The automated acceptance starts from the local `fixtures/sample-app` URL and the one-paragraph brief in `fixtures/reference-film/BRIEF.md`. It uses the real “New project” form to create “Launch week”, with local narration, event-driven zoom/cursor, word-synced captions, procedural SFX and an original synthesized pad. Acme Projects is a fixture; “Try it free” is an editorial CTA for the requested test film, not a claim about a commercial product.

## Automated procedure

Run after `./bin/demoreel.mjs doctor` reports all required tools ready:

```sh
DEMOREEL_SLOW=1 node --test test/e2e.slow.test.ts
```

The test uses a temporary DEMOREEL_HOME, removes the ElevenLabs key from its own environment, selects Kokoro/Whisper, and sets Hugging Face offline mode. It serves only the local fixture and runs these CLI operations with `--json` (the generated `commands.jsonl` records arguments and exit codes):

1. `new e2e --kind demo --app <fixture-url>`; copy the reference brief and three scripts.
2. `voice e2e --engine kokoro --voice af_heart --speed 0.95`.
3. Write `flows/sample.yaml` using the fixture's real labels and a hold long enough to cover narration. `capture web e2e --flow sample --dry-run`, then recording without the flag.
4. `zoomplan e2e --flow sample`; `sfx`; synthesize a 20 s chord pad locally using FFmpeg; `music e2e --file <pad>`.
5. Assemble kit-derived root/scenes from the voice timeline, inline the camera/cursor plan and caption words, place music and action SFX. Trim the capture so the recorded click lands on “Select”, and hover the created project so the camera follows the real result. Assert its name is visible and at least 26 px when the narration says “appears”. Level separate delivery copies of narration with FFmpeg loudnorm (−14.5 LUFS, −2 dBTP) and equal-power centre gain for the stereo mix, retaining the original voice cache and timings. Re-run voice from cache and require zero pending retime edits.
6. `check e2e`; render draft `a.mp4` and `b.mp4`; compare decoded video `framemd5` output.
7. `check e2e --render <a.mp4>`; require zero errors and loudness in range. Probe 1920×1080, 60 fps, audio present, duration 30–45 s and within 0.05 s of the voice timeline.

The test retains its temporary project and prints the path. It saves source/render check reports, loudness measurements and acceptance.json. This is a fixed reference composition standing in for agent-authored scenes; it does not establish that a fresh agent followed the director workflow.

## Current run

Automated reference acceptance **passed**. Retained project: `videos/phase0-1-acceptance/`; watch `videos/phase0-1-acceptance/renders/a.mp4` (the independent second render is `b.mp4`).

| Check | Result |
| --- | --- |
| Voice timeline | 32.208 s, 3 scenes, 87 written caption words |
| Render | 1920×1080, 60 fps, audio present, duration within 0.05 s of timeline |
| Reproducibility | All decoded video frame hashes match across two independent draft renders |
| Source and rendered check | 0 errors, 1 warning: first_frame_empty during the retained title fade |
| Mix | −15.3 LUFS integrated, −4.3 dBTP, zero clipped samples |
| Visual QA | Viewed 12 scene/transition snapshots, then rechecked the corrected result at 16.1 / 18.3 / 21.9 s and the end card |
| Camera regression | The actual bad artifact failed the result-name framing assertion; the corrected flow passes it at “appears” and keeps text ≥26 px |
| Caption regression | White-footage contrast failed at 1.96:1 before the darker backing; Chromium regression passes after it |

The successful reference run is recorded in `videos/phase0-1-acceptance/verification/slow.log`; the retained project also contains commands.jsonl, source-check.json, render-check.json, loudness.json and acceptance.json. The fast suite subsequently passed 164 tests (136 pass, 28 slow skips); typecheck passes. The full slow suite passed all 163 tests, with zero failures or skips (469.965 s). Retained fast/slow/typecheck logs live in the project's verification folder.

Snapshot metadata revealed an npm update check despite telemetry being off. The CLI wrapper now also disables registry update checks and auto-installs. Its new real-child-process regression failed before the fix and passes afterward. That guard was added after the slow run began; it is covered by the subsequent fast suite and focused test. The automated run does not claim a physical network-off test.

## Manual acceptance still required

Start the fixture in a separate terminal from this repository, keeping it open during the fresh-session run:

```sh
node --input-type=module -e 'import { serveStatic } from "./src/lib/serve.ts"; const app = await serveStatic("fixtures/sample-app"); console.log(app.url);'
```

Use the printed local URL in the prompt below. Stop the fixture with Ctrl-C afterward.

Not performed by the automated fixture test:

- Start a fresh Claude Code session with installed tools/models, Wi-Fi off, and the local fixture running. Ask: “Make a 30–45 s demo of the app at <fixture URL> for solo founders; the task is creating a project; CTA 'Try it free'. Use the local voice.” Record commands and whether the agent paused for the storyline choice. Physical Wi-Fi-off behavior has not been verified by setting a model offline environment flag.
- User watches the film and provides a verdict on narration, pacing and picture/action sync. No listening-quality verdict is claimed by the agent.
- ElevenLabs engine swap: not run without a supplied key and explicit spend authorization. When authorized, re-voice, apply retiming and confirm the same scene structure checks cleanly.
- Closing the headed login window was never tested. The earlier browser-exit path was verified; macOS may have displayed an Automation permission prompt during the abandoned AppleScript attempt.
