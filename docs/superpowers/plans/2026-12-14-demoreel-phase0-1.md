# demoreel Phase 0–1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the demoreel workspace through its MVP: an agent-driven, keyless pipeline that turns a web app URL plus a brief into a narrated, auto-zoomed, captioned demo video rendered with HyperFrames.

**Architecture:** A workspace repo holding (1) skills that tell Claude Code/Codex how to direct a video, (2) a `demoreel` CLI in TypeScript (Node 24 type stripping, no build) that wraps a pinned HyperFrames CLI, Playwright capture, local Kokoro/Parakeet voice, opt-in ElevenLabs, FFmpeg sound and checks, and (3) a motion kit of deterministic HyperFrames components copied into each video project. Pure logic lives in `src/lib/` and `kit/lib/` and is unit-tested; side-effecting commands are covered by `DEMOREEL_SLOW=1` integration tests.

**Tech Stack:** Node 24.18 (TypeScript type stripping), HyperFrames CLI 0.10.43, Playwright 1.66.0 (Chromium), yaml 2.9.1, @elevenlabs/elevenlabs-js 2.82.0, GSAP 3.15.1 (vendored into projects), FFmpeg/ffprobe 9.0, Kokoro-82M via `hyperframes tts`, Parakeet/whisper via `hyperframes transcribe`, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-14-demoreel-design.md` (read it alongside this plan; section numbers below refer to it).

**Scope:** Spec Phase 0 (spikes S1–S3) and Phase 1. Phase 2 (`ingest`, `shots`, `brand`, mobile capture, recorded voice, `export`, extra kit components, all style presets) and Phase 3 (3D, Blender, multi-aspect) get their own plans.

## Global Constraints

- macOS arm64 only; Node `>=24.18`; scripts must not rely on GNU-only tool flags.
- HyperFrames pinned **exactly** `0.10.43`, installed as a local dependency and invoked via `node_modules/.bin/hyperframes` — never unpinned `npx hyperframes`.
- Every HyperFrames invocation sets `HYPERFRAMES_NO_TELEMETRY=1` and `HYPERFRAMES_SKIP_SKILLS=1`; never selects `--engine heygen`, `cloud`, `lambda`, `cloudrun`, `auth`, `share`.
- Runtime deps exactly: `hyperframes@0.10.43`, `playwright@1.66.0`, `yaml@^2.9.1`, `@elevenlabs/elevenlabs-js@^2.82.0`, `gsap@3.15.1`. Dev deps: `typescript`, `@types/node`. Anything else needs user approval.
- TypeScript is erasable-syntax only (`erasableSyntaxOnly: true`): no enums, namespaces, parameter properties. Relative imports carry the `.ts` extension.
- External processes run via `execFile`/`spawn` with argument arrays — never a shell string.
- Video names match `^[a-z0-9]+(-[a-z0-9]+)*$`; all writes stay inside `videos/<name>/` or `library/`.
- No API key is needed on any default path. ElevenLabs runs only when the project or flag selects it, never as a fallback, and uncached paid calls require `--yes`.
- The CLI and skills never open, print, copy, or log `.env.local`, `ELEVENLABS_API_KEY`, or `videos/*/.auth/` contents; `doctor` reports only present/absent.
- Renders are deterministic: no CDN, network, timers, `Date.now()`, or unseeded randomness inside compositions; all assets local.
- Default render: 1920×1080 (16:9), 1080×1920 (9:16), 1080×1080 (1:1); fps 30, or 60 for `kind: demo`.
- Mix target: integrated −16 to −14 LUFS, true peak ≤ −1 dBTP.
- Reference-repo code ported from danilocasim/video-editor keeps its MIT notice in `THIRD_PARTY_NOTICES.md`; vendored HyperFrames skills keep Apache-2.0 notices.
- Git: `git init` and every "Commit" step run only if the user has authorized commits for this execution; otherwise skip them and list the uncommitted files in the task report.

## Review Focus

1. **Elements that appear late or animate in** (spinners, toasts, lazy lists): a flow step must auto-wait, and a missing element fails with the step number and locator, not a 30 s Playwright stack trace. → Task 8 tests `delayed button is clicked` and `missing locator error names step`.
2. **Script text with numbers, currency, acronyms and curly quotes** (`$49/mo`, `3×`, `SaaS`, `“Launch”`): captions keep the written form and still get timings. → Task 9 tests `number spans`, `lexicon spans`, `curly quotes and em dashes`.
3. **Interrupted voice runs** (Ctrl-C or a crash mid-scene): a half-written take must never be reused as a cache hit. → Task 11 test `partial take is regenerated`.
4. **Paths with spaces** (workspace or input files in a folder like `My Apps/`): every command works. → Task 5 test `new works in a workspace path with spaces`.
5. **Re-running capture over an existing take** that a composition already references: refuse unless `--force`, and keep `take.prev.mp4` when forced. → Task 8 test `capture refuses to overwrite without --force`.

---

## Phase 0 — Spikes (throwaway)

Spikes live in `spikes/` (gitignored), have no tests, and end in a findings file that later tasks read. Do not import spike code from `src/`.

### Task 1: S1 — high-resolution web capture

**Files:**
- Create: `spikes/s1/package.json` (deps: `playwright@1.66.0`), `spikes/s1/run.mjs`, `spikes/s1/page.html`
- Create: `docs/spikes/S1-capture.md`

**Interfaces:**
- Produces: a decision in `docs/spikes/S1-capture.md` on a line `DECISION: screencast | recordVideo | <other>`, plus the exact Playwright/CDP calls and FFmpeg arguments, consumed by Task 8.

- [ ] **Step 1:** Build `page.html`: a 1440×900 page with 14 px body text, a button at a known position that visibly changes on press, and a text clock updating every 100 ms (for timing checks).
- [ ] **Step 2:** In `run.mjs`, record the same 6 s interaction (click the button at t≈2 s) at viewport 1440×900, `deviceScaleFactor: 2`: (a) Playwright `recordVideo` at size 2880×1800; (b) CDP `Page.startScreencast` (`format: "png"` or `jpeg` quality 100, `everyNthFrame: 1`), saving each frame with its `metadata.timestamp`, assembled by the FFmpeg concat demuxer with per-frame durations into CFR 60 fps H.264 `-crf 16 -pix_fmt yuv420p`; (c) any third mechanism found promising (optional).
- [ ] **Step 3:** For each output record: resolution (`ffprobe`), effective fps, file size, a 200% crop of the 14 px text (PNG in `spikes/s1/out/`), and the offset between the logged click time and the first frame showing the pressed state.
- [ ] **Step 4:** Write `docs/spikes/S1-capture.md`: results table, the `DECISION:` line (pass: full 2× resolution, text crisp at 200% crop, click offset within ±1 frame at 60 fps after a constant correction), the correction constant, and the code snippet for the chosen mechanism.

### Task 2: S2 — local voice and word timings

**Files:**
- Create: `spikes/s2/scripts/{a,b,c}.txt`, `spikes/s2/run.mjs`
- Create: `docs/spikes/S2-voice.md`

**Interfaces:**
- Produces in `docs/spikes/S2-voice.md`: `PROVISION:` lines (exact commands making `hyperframes tts` find Kokoro deps; consumed by Task 6), `TRANSCRIPT_SHAPE:` (path and JSON fields `hyperframes transcribe --json` writes; consumed by Task 11), `ASR_DEFAULT: parakeet|whisper`, and measured timing agreement.

- [ ] **Step 1:** Install `hyperframes@0.10.43` in `spikes/s2/`. Write three 15–25 word scripts: plain prose; numbers/currency/acronyms (`Plans start at $49 a month. SaaS teams ship 3× faster.`); product names.
- [ ] **Step 2:** Make `hyperframes tts` work with a uv-managed Python 3.12 venv (system Python is 3.14). Record every command needed.
- [ ] **Step 3:** For each script: `tts` with voices `af_heart` and `am_michael`; `transcribe --engine whisper` and, after `hyperframes models install parakeet` (~640 MB), `--engine parakeet`, each with `--dir` set to a fresh temp folder.
- [ ] **Step 4:** Measure word recall per engine vs the script (case/punctuation-insensitive) and the median absolute difference of word start times between engines on matched words (timing-error proxy; target < 0.08 s). Burn captions onto a black video with the audio for script b (`ffmpeg -vf subtitles=`) and note it for the user to watch.
- [ ] **Step 5:** Write `docs/spikes/S2-voice.md` with the lines above, the recall/timing table, and Kokoro generation speed (audio seconds per wall second).

### Task 3: S3 — render cost on this machine

**Files:**
- Create: `spikes/s3/` (project from pinned `hyperframes init`), `docs/spikes/S3-render.md`

**Interfaces:**
- Produces: `WORKERS: <n>` and `DETERMINISTIC: yes|no` lines consumed by Task 15 and Task 17.

- [ ] **Step 1:** Author a 20 s 1920×1080 60 fps composition: the S1 2880×1800 take in a stage, a GSAP camera tween (scale 1→1.8→1 with translation), a cursor element, and word captions.
- [ ] **Step 2:** Render draft and final quality; record wall time, peak memory (`/usr/bin/time -l`), size. Render final twice and compare `ffmpeg -i X -f framemd5 -` outputs.
- [ ] **Step 3:** Write `docs/spikes/S3-render.md` with timings, `WORKERS:` (highest worker count under 12 GB peak), and `DETERMINISTIC:` (if no, list differing frames and suspected cause).
- [ ] **Step 4:** If any spike fails its criteria, stop and report to the user; how to proceed is their decision.

---

## Phase 1 — MVP

### Task 4: Workspace scaffold and CLI core

**Files:**
- Create: `package.json`, `tsconfig.json`, `.gitignore`, `.env.example`, `THIRD_PARTY_NOTICES.md`, `LICENSE` (MIT), `bin/demoreel.mjs`, `src/cli.ts`, `src/lib/paths.ts`, `src/lib/env.ts`, `src/lib/run.ts`, `src/lib/output.ts`, `src/lib/types.ts`
- Test: `test/paths.test.ts`, `test/env.test.ts`, `test/cli.test.ts`

**Interfaces:**
- Produces:
  - `src/lib/paths.ts`: `workspaceRoot(): string` (env `DEMOREEL_HOME`, else repo root), `assertVideoName(name: string): string` (throws `Error("Invalid video name …")`), `videoDir(name: string): string`, `requireVideo(name: string): string` (throws if `index.html` missing), `libraryDir(...parts: string[]): string`.
  - `src/lib/env.ts`: `loadEnv(root?: string): void` (loads `.env.local` via `process.loadEnvFile` without overriding exported vars), `hasElevenLabsKey(): boolean` (non-empty).
  - `src/lib/run.ts`: `HYPERFRAMES_VERSION = "0.10.43"`; `run(cmd: string, args: string[], opts?: { cwd?: string; env?: Record<string,string>; inherit?: boolean }): Promise<{ code: number; stdout: string; stderr: string }>`; `hf(args: string[], opts?: { cwd?: string; inherit?: boolean })` (same return; local binary + the two env vars); `ffprobeJson(file: string): Promise<any>`; `durationOf(file: string): Promise<number>`.
  - `src/lib/output.ts`: `emit(result: unknown, human: string, json: boolean): void`.
  - `src/lib/types.ts`: `TimedWord { id?: string; text: string; start: number; end: number }`; `Box { x: number; y: number; w: number; h: number }`; `Point { x: number; y: number }`; `CaptureEventType = "goto"|"click"|"type"|"press"|"scroll"|"hover"`; `CaptureEvent { t: number; type: CaptureEventType; scene?: string; point?: Point; box?: Box; label?: string; text?: string; end?: number; url?: string }` (viewport CSS px; seconds from take start); `EventLog { viewport: { w: number; h: number; scale: number }; fps: number; duration: number; events: CaptureEvent[] }`; `Take { audioPath: string; duration: number; words: TimedWord[] }`.
  - `src/cli.ts`: `main(argv: string[]): Promise<number>`; `COMMANDS: Record<string, { summary: string; run(args: string[]): Promise<number> }>`; every command accepts `--json`; exit 0 ok, 1 failure, 2 usage error. `main` calls `loadEnv()` first.
  - `package.json` scripts: `test` = `node --test "test/**/*.test.ts"`; `test:slow` = `DEMOREEL_SLOW=1 node --test --test-concurrency=1 "test/**/*.test.ts"`; `typecheck` = `tsc --noEmit`. `bin: { "demoreel": "bin/demoreel.mjs" }`, `engines.node: ">=24.18"`, `"type": "module"`.
  - `.gitignore`: `node_modules/`, `videos/`, `library/music/*`, `library/sfx/*`, `library/voices/*`, `.env.local`, `spikes/`, `**/.auth/`. `.env.example`: `ELEVENLABS_API_KEY=` (empty) and the `DEMOREEL_*` preferences from spec §5.9.

- [ ] **Step 1:** If commits are authorized, `git init` with branch `main`; otherwise skip.
- [ ] **Step 2: Write failing tests**

```ts
// test/paths.test.ts
test("valid names pass", () => assert.equal(assertVideoName("launch-week-2"), "launch-week-2"));
test("invalid names throw", () => {
  for (const bad of ["Launch", "a b", "../x", "x/y", "-x", "x-", ""]) assert.throws(() => assertVideoName(bad), /Invalid video name/);
});
test("videoDir honours DEMOREEL_HOME", () => { process.env.DEMOREEL_HOME = "/tmp/ws"; assert.equal(videoDir("a"), "/tmp/ws/videos/a"); });
// test/env.test.ts
test("exported key wins over .env.local", () => { /* tmp .env.local has ELEVENLABS_API_KEY=file; process.env value "shell"; loadEnv(tmp) → "shell" */ });
test("hasElevenLabsKey is false for empty value", () => { process.env.ELEVENLABS_API_KEY = ""; assert.equal(hasElevenLabsKey(), false); });
// test/cli.test.ts
test("--help lists every registered command and exits 0", async () => { /* stdout contains every key of COMMANDS; code 0 */ });
test("unknown command exits 2", async () => assert.equal(await main(["nope"]), 2));
```

- [ ] **Step 3:** Run `npm test` — expect FAIL (modules missing).
- [ ] **Step 4:** Implement; `npm install` the pinned deps; `bin/demoreel.mjs` = `#!/usr/bin/env node` importing `../src/cli.ts` and exiting with `main`'s code.
- [ ] **Step 5:** `npm test` and `npm run typecheck` — PASS. `npm link && demoreel --help` prints the command list.
- [ ] **Step 6: Commit** — `feat: scaffold demoreel workspace and CLI core`

### Task 5: Vendored HyperFrames skills, project config and `new`

**Files:**
- Create: `scripts/vendor-skills.sh`, `.agents/skills/vendor/{hyperframes,hyperframes-cli,hyperframes-registry,media-use}/`, `.agents/skills/vendor/skills-lock.json`, `.claude/skills/*` symlinks, `LICENSES/Apache-2.0.txt`
- Create: `src/lib/config.ts`, `src/commands/new.ts`
- Test: `test/skills-vendor.test.ts`, `test/config.test.ts`, `test/new.slow.test.ts`

**Interfaces:**
- Consumes: Task 4 `paths`, `hf`.
- Produces:
  - `Kind = "demo"|"marketing"|"launch"`; `Aspect = "16:9"|"9:16"|"1:1"`; `DemoConfig { kind: Kind; aspect: Aspect; fps: 30|60; style: "clean"; voice: { engine: "kokoro"|"elevenlabs"; id: string; model?: string; speed: number }; captions: boolean; music: { file?: string }; app: { url?: string; repo?: string } }`.
  - `defaultsFor(kind: Kind, aspect: Aspect): DemoConfig` — demo: fps 60, captions true; marketing/launch: fps 30, captions false; any `9:16`: captions true; voice `{ engine: "kokoro", id: "af_heart", speed: 1 }`. `voiceDefaults(engine)`: elevenlabs → id `JBFqnCBsd6RMkjVDRZzb`, model `eleven_v4`.
  - `dimsFor(aspect: Aspect): { w: number; h: number }`; `readConfig(name): Promise<DemoConfig>`; `writeConfig(name, cfg): Promise<void>` (YAML, `videos/<name>/demo.yaml`).
  - `demoreel new <name> --kind <k> [--aspect] [--app <url-or-path>]` → HyperFrames init output plus `demo.yaml`, folders `flows/ script/ assets/{ui,vo,audio,fonts,brand}/ compositions/ renders/ lib/ kit/`, `lib/gsap.min.js` from `node_modules/gsap/dist/`, repo `kit/` copied to project `kit/`. Existing folder → exit 1, nothing changed.

- [ ] **Step 1:** Write `scripts/vendor-skills.sh`: clone `https://github.com/heygen-com/hyperframes` at tag `v0.10.43` (if absent, the commit matching the npm publish of 0.10.43; record the SHA) into a temp dir; copy `skills/{hyperframes,hyperframes-cli,hyperframes-registry,media-use}` into `.agents/skills/vendor/`; write `skills-lock.json` `{ "hyperframesVersion": "0.10.43", "source": "github:heygen-com/hyperframes", "ref": "<tag-or-sha>", "copiedAt": "<ISO date>" }`; create relative links `.claude/skills/<name> -> ../../.agents/skills/vendor/<name>`; add the Apache-2.0 notice and license text. Run it.
- [ ] **Step 2: Write failing tests**

```ts
// test/skills-vendor.test.ts
test("lock matches the pinned CLI", () => assert.equal(lock.hyperframesVersion, HYPERFRAMES_VERSION));
test("every .claude/skills entry is a relative symlink to a SKILL.md", () => { /* lstat isSymbolicLink; readlink not absolute; SKILL.md exists at target */ });
// test/config.test.ts
test("demo defaults", () => { const c = defaultsFor("demo", "16:9"); assert.equal(c.fps, 60); assert.equal(c.captions, true); });
test("vertical turns captions on", () => assert.equal(defaultsFor("marketing", "9:16").captions, true));
test("dims", () => { assert.deepEqual(dimsFor("9:16"), { w: 1080, h: 1920 }); assert.deepEqual(dimsFor("1:1"), { w: 1080, h: 1080 }); });
test("config round-trips through YAML", async () => { /* writeConfig then readConfig deepEqual */ });
// test/new.slow.test.ts
test("new creates a complete project", async () => { /* DEMOREEL_HOME=tmp; main(["new","t1","--kind","demo"]) === 0; index.html, demo.yaml, lib/gsap.min.js exist; root data-width="1920" */ });
test("new refuses an existing project", async () => { /* second call → 1; directory listing unchanged */ });
test("new works in a workspace path with spaces", async () => { /* DEMOREEL_HOME=join(tmp,"My Apps") → 0 */ });
```

- [ ] **Step 3:** Run — FAIL. Read `node_modules/.bin/hyperframes init --help` for the 0.10.43 flag names (non-interactive, skip skills, skip transcribe, resolution) before Step 4.
- [ ] **Step 4:** Implement `config.ts` and `commands/new.ts`; register `new`.
- [ ] **Step 5:** `npm test` and `npm run test:slow -- --test-name-pattern=new` — PASS.
- [ ] **Step 6: Commit** — `feat: vendor HyperFrames 0.10.43 skills, project config, new command`

### Task 6: `doctor`

**Files:**
- Create: `src/lib/probes.ts`, `src/commands/doctor.ts`
- Test: `test/doctor.test.ts`

**Interfaces:**
- Consumes: Task 4 `run`, `hf`, `hasElevenLabsKey`; S2 `PROVISION:`.
- Produces:
  - `ProbeResult { ok: boolean; version?: string; detail?: string }`.
  - `CHECKS: Array<{ id: string; required: boolean; phase: 1|2|3; fix?: { describe: string; cmd: string; args: string[] } }>` with ids `node, ffmpeg, ffprobe, hyperframes, chromium, kokoro, asr, elevenlabs-key, simctl, adb, maestro, blender`; required: `node, ffmpeg, ffprobe, hyperframes, chromium, kokoro, asr`.
  - `evaluate(results: Record<string, ProbeResult>): { ok: boolean; rows: Array<{ id: string; required: boolean; ok: boolean; version?: string; detail?: string }> }` (pure).
  - `probeAll(): Promise<Record<string, ProbeResult>>`. `asr` ok if Parakeet is installed (`hf models list --json`) or whisper is available. `elevenlabs-key` detail is exactly `"present"` or `"absent"`.
  - `demoreel doctor [--fix] [--yes]`: prints the table; `--fix` asks `Install <describe>? [y/N]` per failing required check (all accepted with `--yes`), runs the fix, re-probes. Fixes: ffmpeg → `brew install ffmpeg`; chromium → `npx playwright install chromium`; kokoro → S2 `PROVISION:` commands with venv at `~/.demoreel/kokoro-venv`; asr → `hf models install parakeet`. Exit 0 iff all required ok.

- [ ] **Step 1: Write failing tests**

```ts
test("all required ok → ok", () => assert.equal(evaluate(allOk()).ok, true));
test("missing optional maestro is still ok", () => assert.equal(evaluate({ ...allOk(), maestro: { ok: false } }).ok, true));
test("missing kokoro is not ok", () => assert.equal(evaluate({ ...allOk(), kokoro: { ok: false } }).ok, false));
test("elevenlabs-key row never contains the key", async () => { process.env.ELEVENLABS_API_KEY = "sk_secret"; const r = await probeElevenLabsKey(); assert.equal(r.detail, "present"); assert.ok(!JSON.stringify(r).includes("sk_secret")); });
```

- [ ] **Step 2–4:** Run (FAIL) → implement → `npm test` (PASS). Run `demoreel doctor` on this Mac and paste its table in the task report.
- [ ] **Step 5: Commit** — `feat: doctor command`

### Task 7: Flow schema and event log

**Files:**
- Create: `src/lib/flow.ts`, `src/lib/events.ts`
- Test: `test/flow.test.ts`, `test/events.test.ts`

**Interfaces:**
- Consumes: Task 4 types.
- Produces:
  - `Locator = string | { role: string; name?: string } | { label: string } | { text: string } | { css: string } | { testId: string }` (bare string = visible text).
  - `Step = { goto: string } | { hold: number } | { mark: string } | { click: Locator } | { type: Locator & { text: string; cps?: number } } | { press: string } | { waitFor: Locator } | { scroll: { to: Locator; duration?: number } } | { hover: Locator }`.
  - `Flow { app: string; viewport: { width: number; height: number; scale: number }; auth?: string; clean: string[]; holdAfter: number; steps: Step[] }`; defaults: viewport `{ 1440, 900, 2 }`, `clean: []`, `holdAfter: 0.8`, `cps: 14`, scroll `duration: 0.8`.
  - `parseFlow(yamlText: string): Flow` — throws `FlowError` with `step <n> (<key>): <problem>` (1-based).
  - `class EventRecorder { constructor(viewport: EventLog["viewport"], fps: number); mark(scene: string): void; add(e: Omit<CaptureEvent, "scene">): void; finish(duration: number): EventLog }` — attaches the current mark; `finish` sorts by `t`.

- [ ] **Step 1: Write failing tests**

```ts
test("spec example parses with defaults", () => { const f = parseFlow(SPEC_EXAMPLE_YAML); assert.equal(f.steps.length, 9); assert.equal(f.holdAfter, 0.8); assert.deepEqual(f.viewport, { width: 1440, height: 900, scale: 2 }); });
test("type step keeps locator and text", () => assert.deepEqual(parseFlow(Y(`steps: [{ type: { label: "Name", text: "Hi" } }]`)).steps[0], { type: { label: "Name", text: "Hi", cps: 14 } }));
test("unknown step key names the step", () => assert.throws(() => parseFlow(Y(`steps: [{ goto: "/" }, { tap: "x" }]`)), /step 2 \(tap\)/));
test("hold must be positive", () => assert.throws(() => parseFlow(Y(`steps: [{ hold: -1 }]`)), /step 1 \(hold\)/));
test("missing app is an error", () => assert.throws(() => parseFlow("steps: []"), /app/));
test("events carry the current mark", () => { const r = new EventRecorder({ w: 1440, h: 900, scale: 2 }, 60); r.mark("02-problem"); r.add({ t: 1, type: "click" }); assert.equal(r.finish(5).events[0].scene, "02-problem"); });
test("events are sorted and duration recorded", () => { /* add t=2 then t=1 → times [1,2]; duration 5 */ });
```

(`Y(s)` prefixes `app: http://x\n` so only the tested field varies.)

- [ ] **Step 2–4:** Run (FAIL) → implement → run (PASS).
- [ ] **Step 5: Commit** — `feat: flow schema and event log`

### Task 8: `capture web` and `login`

**Files:**
- Create: `src/capture/record.ts`, `src/capture/runner.ts`, `src/commands/capture.ts`, `src/commands/login.ts`, `src/lib/serve.ts`, `fixtures/sample-app/{index.html,app.js}`, `fixtures/flows/sample.yaml`
- Test: `test/capture.slow.test.ts`

**Interfaces:**
- Consumes: Task 7 `parseFlow`, `EventRecorder`; Task 4 `paths`, `run`; Task 5 `readConfig`; S1 `DECISION:`.
- Produces:
  - `startTake(page: Page, outPath: string, fps: number): Promise<{ t0: number; stop(): Promise<{ path: string; duration: number }> }>` (in `record.ts`) — the S1 mechanism; `t0` is the clock origin for event times (apply S1's correction constant); output CFR at `fps`, H.264 `-crf 16 -pix_fmt yuv420p`, viewport × scale.
  - `runFlow(flow: Flow, o: { baseDir: string; outDir: string; dryRun: boolean; device?: string; fps: number }): Promise<CaptureResult>`; `CaptureResult { dir: string; take?: string; steps: string[]; events?: string; dryRun: boolean }`. Behavior: Playwright locators by role/label/text/testId/css; real cursor hidden by injected CSS `* { cursor: none !important }`; `clean` selectors get `visibility: hidden`; each action logs a `CaptureEvent` with the element box and point (box centre) and then holds `holdAfter`; typing via `pressSequentially` with delay `1000 / cps` ms; a locator not found within 10 s throws `Error("step <n> (<key>): no element matches <locator>")`; after each step saves `step-NN.png` at device scale; `device` uses Playwright's `devices[name]`.
  - `serveStatic(dir: string): Promise<{ url: string; close(): Promise<void> }>` (in `serve.ts`).
  - `demoreel capture web <name> --flow <file> [--dry-run] [--device "iPhone 15"] [--force]` → `videos/<name>/assets/ui/<flow-id>/` (`flow-id` = flow file stem) containing `take.mp4`, `step-NN.png`, `events.json`. Existing `take.mp4` without `--force` → exit 1; with `--force` the old take is renamed `take.prev.mp4` first. `--dry-run`: headless, nothing recorded, prints each step ✓/✗. `fps` from `demo.yaml`.
  - `demoreel login <name> --url <url>`: headed Chromium; on window close saves `storageState` to `videos/<name>/.auth/state.json` with mode 0600; prints only the path.
  - Fixture app: "New project" button that appears after 1 s; dialog with input labelled "Project name"; Enter adds a row; `#cookie-banner`; long `#activity` list.

- [ ] **Step 1: Write failing tests** (`DEMOREEL_SLOW=1`; each serves `fixtures/sample-app` and uses a temp `DEMOREEL_HOME` project from `new`)

```ts
test("dry run passes on the sample flow", async () => assert.equal(await main(["capture", "web", "t1", "--flow", SAMPLE, "--dry-run"]), 0));
test("missing locator error names step", async () => { /* click: "Does not exist" at step 3 → exit 1; stderr matches /step 3 \(click\): no element matches/ */ });
test("delayed button is clicked", async () => { /* click "New project" right after goto succeeds; that event's t >= 1.0 */ });
test("capture writes a 2x take, step stills and events", async () => {
  // take.mp4: width 2880, height 1800, avg_frame_rate "60/1"; steps.length === flow steps
  // each click: point inside box; 0 <= t <= duration; scene set after a mark
});
test("clean selectors are hidden in stills", async () => { /* #cookie-banner region in step-01.png equals page background colour */ });
test("capture refuses to overwrite without --force", async () => { /* second run → 1; with --force → 0 and take.prev.mp4 exists */ });
test("mobile-web device emulation", async () => { /* --device "iPhone 15" → take width 393 * 3 */ });
```

- [ ] **Step 2:** `npm run test:slow -- --test-name-pattern=capture` — FAIL.
- [ ] **Step 3:** Implement, following `docs/spikes/S1-capture.md`.
- [ ] **Step 4:** Run — PASS. Manually run `demoreel login` on the fixture URL, close the window, confirm `.auth/state.json` exists with `-rw-------`.
- [ ] **Step 5: Commit** — `feat: web capture with event log, login`

### Task 9: Lexicon and word alignment

**Files:**
- Create: `src/lib/lexicon.ts`, `src/lib/numbers.ts`, `src/lib/align.ts`
- Test: `test/lexicon.test.ts`, `test/align.test.ts`

**Interfaces:**
- Consumes: Task 4 `TimedWord`.
- Produces:
  - `parseLexicon(yamlText: string): Map<string, string>` (whole-word, case-sensitive keys).
  - `numberToWords(n: number): string` (0–999 999 999 and decimals); spoken expansions inside `speak`: `$49` → "forty nine dollars", `3×` → "three times", `%` → "percent".
  - `speak(written: string, lex: Map<string, string>): { spoken: string; tokens: Array<{ written: string; spoken: string[] }> }` — one entry per whitespace-split written token (punctuation kept); a token with no spoken form (e.g. `—`) has `spoken: []`.
  - `alignWords(written: string, recognized: TimedWord[], lex?: Map<string, string>): { words: TimedWord[]; confidence: number }` — one `TimedWord` per written token that has a spoken form (tokens with `spoken: []` are appended to the previous word's text); written spelling; ids `w0…`; case/punctuation-insensitive comparison of spoken forms; a token spanning several spoken words takes first.start → last.end; unmatched tokens interpolated between neighbours in proportion to character length; `confidence` = matched spoken words / total spoken words; starts monotonic non-decreasing.

- [ ] **Step 1: Write failing tests**

```ts
const R = (s: string) => s.split(" ").map((text, i) => ({ text, start: i * 0.5, end: i * 0.5 + 0.4 }));
test("exact match keeps written spelling", () => { const { words, confidence } = alignWords("Hello, World!", R("hello world")); assert.deepEqual(words.map(w => w.text), ["Hello,", "World!"]); assert.equal(confidence, 1); });
test("number spans", () => assert.deepEqual(alignWords("Only $49 today", R("only forty nine dollars today")).words[1], { id: "w1", text: "$49", start: 0.5, end: 1.9 }));
test("lexicon spans", () => assert.equal(alignWords("SaaS teams", R("sass teams"), parseLexicon("SaaS: sass")).confidence, 1));
test("missing ASR word is interpolated", () => { const { words, confidence } = alignWords("ship it fast", [{ text: "ship", start: 0, end: 0.3 }, { text: "fast", start: 0.8, end: 1.1 }]); assert.ok(words[1].start >= 0.3 && words[1].end <= 0.8); assert.ok(confidence < 1); });
test("extra ASR words are ignored", () => assert.equal(alignWords("go now", R("uh go now")).words.length, 2));
test("curly quotes and em dashes", () => { const r = alignWords("“Launch” — now", R("launch now")); assert.equal(r.confidence, 1); assert.deepEqual(r.words.map(w => w.text), ["“Launch” —", "now"]); });
test("starts are monotonic", () => { /* fixed messy input; every words[i].start >= words[i-1].start */ });
test("speak maps tokens", () => assert.deepEqual(speak("3× faster", new Map()).tokens[0], { written: "3×", spoken: ["three", "times"] }));
```

- [ ] **Step 2–4:** Run (FAIL) → implement (algorithm is the builder's choice, spec §7) → run (PASS).
- [ ] **Step 5: Commit** — `feat: lexicon and script-to-ASR word alignment`

### Task 10: Timeline port

**Files:**
- Create: `src/lib/timeline.ts`, `src/lib/words.ts` (ported from reference `scripts/lib/timeline.mjs` and `scripts/lib/words.mjs`, MIT)
- Test: `test/timeline.test.ts` (ported from reference `scripts/lib/timeline.test.mjs`)

**Interfaces:**
- Consumes: Task 4 `TimedWord`.
- Produces (reference behavior and defaults, typed):
  - `parseSceneFile(raw: string): { text: string; silent?: number; after?: number }`
  - `Timeline { lead: number; gap: number; preroll: number; speechEnd: number; total: number; scenes: Array<{ id: string; audio: string | null; start: number; duration: number; end: number; words: TimedWord[]; window: { start: number; duration: number } }>; words: TimedWord[] }`
  - `buildTimeline(scenes: Array<{ id: string; audio: string | null; duration: number; words: TimedWord[]; after?: number }>, o?: { lead?: number; gap?: number; preroll?: number; endHold?: number }): Timeline` (defaults 0.3 / 0.4 / 0.15 / 2.5)
  - `retimePlan(t: Timeline, clips: Map<string, { start: number; duration: number; track: string }>): Array<{ verb: "trim" | "move"; ref: string; duration?: string; time?: string }>`
  - `clipsInHtml(html: string): Map<string, { start: number; duration: number; track: string }>`
  - `duckLane(scenes: Timeline["scenes"], o?): { version: 1; lanes: Array<{ target: "volume"; points: Array<{ t: number; v: number }> }> }`
  - `audioTags(t: Timeline, o?: { trackIndex?: number }): string` (default 20)
  - `bgmTag(t: Timeline, src = "assets/audio/bgm.mp3"): string` (the reference's inline bgm tag, extracted)
  - `wordsFromAlignment(a: { characters: string[]; characterStartTimesSeconds: number[]; characterEndTimesSeconds: number[] }): TimedWord[]`

- [ ] **Step 1:** Port every reference test into `test/timeline.test.ts`, plus `test("bgmTag duration equals total")`.
- [ ] **Step 2–4:** Run (FAIL) → port with types → run (PASS). Add the danilocasim/video-editor MIT notice to `THIRD_PARTY_NOTICES.md` and a header comment in both files.
- [ ] **Step 5: Commit** — `feat: port timeline and retime logic from reference (MIT)`

### Task 11: Voice engines, `voice` and `voices`

**Files:**
- Create: `src/voice/engine.ts`, `src/voice/kokoro.ts`, `src/voice/elevenlabs.ts`, `src/voice/pipeline.ts`, `src/lib/atomic.ts`, `src/commands/voice.ts`, `src/commands/voices.ts`
- Test: `test/voice-pipeline.test.ts`, `test/elevenlabs.test.ts`, `test/kokoro.slow.test.ts`, `test/fixtures/elevenlabs-response.json`

**Interfaces:**
- Consumes: Task 9 `speak`, `alignWords`, `parseLexicon`; Task 10 timeline functions; Task 5 `readConfig`, `voiceDefaults`; Task 4 `hf`, `hasElevenLabsKey`, `durationOf`, `HYPERFRAMES_VERSION`; S2 `TRANSCRIPT_SHAPE:`, `ASR_DEFAULT:`.
- Produces:
  - `engine.ts`: `VoiceOptions { voice: string; model?: string; speed: number }`; `SceneText { id: string; written: string; spoken: string; prev?: string; next?: string }`; `interface VoiceEngine { readonly id: "kokoro" | "elevenlabs"; readonly paid: boolean; cacheKeyParts(o: VoiceOptions): unknown[]; synthesize(s: SceneText, outBase: string, o: VoiceOptions, lex: Map<string, string>): Promise<Take & { confidence: number }> }` (`outBase` has no extension).
  - `kokoro.ts` `KokoroEngine`: `hf tts --text-file <tmp> --voice --speed -o <outBase>.wav` → `hf transcribe <wav> --engine <ASR_DEFAULT> --json --dir <tmpdir>` → `alignWords(written, recognized, lex)`; throws if confidence < 0.6.
  - `elevenlabs.ts` `ElevenLabsEngine` (`paid: true`): constructor throws `Error("ELEVENLABS_API_KEY is not set; add it to .env.local or export it")` when `!hasElevenLabsKey()`, before any network use; accepts an optional injected client for tests; `textToSpeech.convertWithTimestamps(voice, { text: spoken, modelId, outputFormat: "mp3_44100_128", previousText, nextText })` → `<outBase>.mp3`; words via `wordsFromAlignment` then `alignWords(written, words, lex)`.
  - `atomic.ts`: `writeAtomic(path: string, data: string | Buffer): Promise<void>` (temp file + rename).
  - `pipeline.ts`: `class PaidCallNotConfirmed extends Error { scenes: string[]; chars: number }`; `voiceProject(name: string, o: { engine?: "kokoro" | "elevenlabs"; voice?: string; model?: string; speed?: number; only?: string[]; yes: boolean; engineOverride?: VoiceEngine }): Promise<VoiceReport>`; `VoiceReport { scenes: Array<{ id: string; status: "cached" | "generated" | "silent"; words: number; start: number; end: number; confidence?: number }>; total: number; speechEnd: number; edits: number; paidChars: number }`. Reads `script/*.txt` (lexical order) and optional `script/lexicon.yaml`; cache meta `assets/vo/<id>.json` = `{ hash, engine, written, duration, words }` written after the audio, both via `writeAtomic`; cache hit requires both files and hash = sha1 of `[engine.id, spoken, ...engine.cacheKeyParts(o), HYPERFRAMES_VERSION]`; for a paid engine, `paidChars` = summed spoken length of scenes to generate, and `paidChars > 0 && !yes` throws `PaidCallNotConfirmed` before writing anything; warns per scene when confidence < 0.9. Writes `timeline.json`, `captions.json`, `audio.html` (`audioTags` + `bgmTag`), `retime.plan.json` (via `clipsInHtml(index.html)`) to `assets/vo/`.
  - `demoreel voice <name> [--engine] [--voice] [--model] [--speed] [--only a,b] [--yes]` (flags override `demo.yaml`); prints the per-scene table like the reference, plus `paid characters: N` for paid runs; `PaidCallNotConfirmed` → exit 1 with scenes and character count and "re-run with --yes to spend credits".
  - `demoreel voices [--engine kokoro|elevenlabs] [--search q] [--samples]`: Kokoro `--samples` renders "This is how your demo will sound." for each English voice (ids starting `a`/`b` from `hf tts --list --json`) into `library/voices/<id>.wav`; elevenlabs lists the account's voices (id and name; port the call from reference `scripts/voices.mjs`).

- [ ] **Step 1: Write failing tests** (pipeline tests inject a fake engine that writes a 1 s silent WAV via ffmpeg and returns fixed words)

```ts
test("first run generates every voiced scene and writes artifacts", async () => { /* 2 voiced + 1 "# silent: 2" → [generated, generated, silent]; timeline.json total === report.total; captions.json length === words total */ });
test("second run is fully cached", async () => { /* fake.calls unchanged; statuses cached/silent */ });
test("--only forces one scene", async () => { /* only ["01-a"] → 01-a generated, 02-b cached */ });
test("changing voice invalidates cache", async () => { /* voice x then y → both regenerated */ });
test("partial take is regenerated", async () => { /* (a) delete 01-a.json, keep audio → regenerated; (b) truncate 01-a.json → regenerated */ });
test("paid engine without --yes refuses and writes nothing", async () => { /* rejects PaidCallNotConfirmed; .scenes ["01-a","02-b"], .chars === spoken lengths; no new files in assets/vo; fake.calls 0 */ });
test("paid engine with everything cached needs no --yes", async () => { /* paidChars 0 → resolves */ });
test("lexicon only changes the spoken text", async () => { /* lexicon "SaaS: sass" → fake receives spoken "sass"; captions.json keeps "SaaS" */ });
// test/elevenlabs.test.ts
test("missing key throws before any request", () => { delete process.env.ELEVENLABS_API_KEY; assert.throws(() => new ElevenLabsEngine(), /ELEVENLABS_API_KEY is not set/); });
test("fixture response maps to written words", async () => { /* injected client returns test/fixtures/elevenlabs-response.json; word texts === written tokens; times from fixture */ });
// test/kokoro.slow.test.ts
test("kokoro scene has aligned words", async () => { /* real run on "Plans start at $49 a month."; confidence >= 0.9; 6 words; last.end <= duration */ });
```

- [ ] **Step 2–4:** Run (FAIL) → implement → `npm test` and `npm run test:slow -- --test-name-pattern=kokoro` (PASS). Run `demoreel voices --samples` and list the files in the task report.
- [ ] **Step 5: Commit** — `feat: local Kokoro and opt-in ElevenLabs voice pipeline`

### Task 12: Sound — `sfx` and `music`

**Files:**
- Create: `src/audio/sfx.ts`, `src/audio/music.ts`, `src/audio/elevenlabs-sound.ts`, `src/commands/sfx.ts`, `src/commands/music.ts`
- Test: `test/sfx.slow.test.ts`, `test/music.slow.test.ts`

**Interfaces:**
- Consumes: Task 4 `run`, `hf`, `durationOf`, `hasElevenLabsKey`, `libraryDir`; Task 11 `PaidCallNotConfirmed` (from `src/voice/pipeline.ts`); Task 10 `Timeline` (reads `assets/vo/timeline.json` if present).
- Produces:
  - `SFX_KINDS = ["click", "tap", "soft-pop", "whoosh", "swoosh-up", "type-tick", "success"] as const`; `SFX_VARIANTS = 3`.
  - `sfxArgs(kind: typeof SFX_KINDS[number], variant: number, out: string): string[]` — FFmpeg `-f lavfi` synthesis, variation derived only from `(kind, variant)`, 48 kHz mono WAV, limited to −1 dBTP. Durations: click/tap/type-tick ≤ 0.12 s; soft-pop ≤ 0.25 s; whoosh/swoosh-up 0.4–0.9 s; success 0.5–1.2 s.
  - `generateSfx(dir = libraryDir("sfx"), regen = false): Promise<string[]>` → `<kind>-<n>.wav`, existing files skipped unless `regen`.
  - `importMusic(name: string, file: string, o?: { seconds?: number }): Promise<{ path: string; duration: number }>` → `videos/<name>/assets/audio/bgm.mp3`; target = `o.seconds` ?? `timeline.total + 3` ?? source duration; loops (`-stream_loop -1`) when shorter; 1.5 s fade-out; `loudnorm` to −16 LUFS; then `hf beats --json` in the project.
  - `demoreel sfx [--regen]`; `demoreel sfx gen <name> "<prompt>" --engine elevenlabs [--seconds] [--name] [--yes]` → `assets/audio/<name>.mp3`; `demoreel music <name> --file <path> [--seconds]`; `demoreel music gen <name> "<prompt>" --engine elevenlabs [--seconds] [--yes]` → generated file then the `importMusic` post-processing. ElevenLabs sound/music calls are ported from reference `scripts/sound.mjs`, refuse without a key, and without `--yes` exit 1 stating the prompt and seconds.

- [ ] **Step 1: Write failing tests**

```ts
test("sfx pack has 21 files within duration bounds", async () => { /* generateSfx(tmp) → 21 paths; each duration within its kind's bounds */ });
test("sfx are deterministic", async () => { /* generate into two dirs → md5 per pair equal */ });
test("sfx peak at or below -1 dBTP and are not silent", async () => { /* ebur128=peak=true true peak <= -1; volumedetect max_volume > -30 dB */ });
test("music loops to timeline total + 3", async () => { /* 5 s sine source; timeline.json total 12 → bgm.mp3 duration 15 ± 0.05 */ });
test("music gen without --yes refuses", async () => { /* key set to dummy; exit 1; message mentions --yes; no file written; injected client not called */ });
```

- [ ] **Step 2–4:** Run (FAIL) → implement → run (PASS).
- [ ] **Step 5: Commit** — `feat: procedural SFX pack, music import, opt-in ElevenLabs sound`

### Task 13: Zoom plan

**Files:**
- Create: `src/lib/zoomplan.ts`, `src/commands/zoomplan.ts`
- Test: `test/zoomplan.test.ts`

**Interfaces:**
- Consumes: Task 4 `EventLog`, `CaptureEvent`, `Box`; Task 5 `dimsFor`, `readConfig`.
- Produces:
  - `CameraKey { t: number; dur: number; x: number; y: number; zoom: number; ease: string; readable: boolean }` — at `t`, start a `dur`-long move to focus point (`x`,`y` in viewport CSS px) at `zoom` (1 = whole stage).
  - `CursorKey { t: number; dur: number; x: number; y: number; action: "show" | "move" | "down" | "up" | "hide" }`.
  - `CameraOpts { frame: { w: number; h: number }; stagePad: number; maxZoom: number; textPx: number; minTextPx: number; move: number; lead: number; idleOut: number; mergeGap: number; fit: number }`; `defaultCameraOpts(frame)` = `{ frame, stagePad: 96, maxZoom: 2, textPx: 14, minTextPx: 26, move: 0.5, lead: 0.1, idleOut: 2.5, mergeGap: 1.2, fit: 0.9 }`.
  - `stageScale(log, o) = (o.frame.w - 2 * o.stagePad) / log.viewport.w`; `readableZoom(log, o) = o.minTextPx / (o.textPx * stageScale(log, o))`.
  - `planCamera(log: EventLog, o: CameraOpts): CameraKey[]` — first key `{ t: 0, dur: 0, zoom: 1 }` at viewport centre; click/type/hover events closer than `mergeGap` whose union box fits form one shot; the shot's move starts at `first.t - lead - move` (clamped ≥ previous key end) with `dur = move`; focus = union-box centre; zoom = `min(maxZoom, fitZoom, max(1, readableZoom))` where `fitZoom` keeps the union box within `fit` of the stage; `readable = zoom >= readableZoom`; ease back to zoom 1 after `idleOut` s without events, and before any `goto`; keys never overlap in time; deterministic.
  - `planCursor(log: EventLog, o = { arrive: 0.45, pressLead: 0.08, press: 0.1 }): CursorKey[]` — `show` at the first pointer event; per click: `move` ending at `t - pressLead` (duration `arrive`), `down` at `t - pressLead`, `up` at `t - pressLead + press`; `hide` at a `type` event's `t`, `show` at its `end`.
  - `demoreel zoomplan <name> --flow <flow-id>` reads `assets/ui/<flow-id>/events.json` and `demo.yaml`, writes `assets/ui/<flow-id>/zoomplan.json` = `{ camera, cursor, stage: { pad, scale }, viewport }`.

- [ ] **Step 1: Write failing tests**

```ts
const LOG = (events: CaptureEvent[]) => ({ viewport: { w: 1440, h: 900, scale: 2 }, fps: 60, duration: 10, events });
const O = defaultCameraOpts({ w: 1920, h: 1080 });
test("readable zoom at 1080p", () => assert.ok(Math.abs(readableZoom(LOG([]), O) - 1.548) < 0.01));
test("one click zooms in before it", () => { const k = planCamera(LOG([click(2, box(1150, 70, 132, 36))]), O); assert.equal(k[0].zoom, 1); assert.ok(Math.abs(k[1].t - 1.4) < 1e-6); assert.ok(k[1].zoom >= 1.548 && k[1].zoom <= 2); assert.equal(k[1].readable, true); });
test("close clicks merge into one shot", () => assert.equal(planCamera(LOG([click(2, b1), click(2.8, b1Neighbour)]), O).filter(k => k.zoom > 1).length, 1));
test("huge box fits instead of reading", () => { const k = planCamera(LOG([click(2, box(0, 0, 1400, 880))]), O)[1]; assert.ok(k.zoom < 1.548); assert.equal(k.readable, false); });
test("idle and goto zoom out", () => { /* click at 2 then nothing → zoom-1 key starting ≈ 4.5; goto at 4 → zoom-1 key ending ≤ 4 */ });
test("keys never overlap", () => { /* 12 mixed events: k[i].t >= k[i-1].t + k[i-1].dur */ });
test("cursor presses on the verb", () => assert.equal(planCursor(LOG([click(2, b1)])).find(k => k.action === "down")!.t, 2 - 0.08));
test("cursor hides while typing", () => { /* type t=3 end=4 → hide at 3, show at 4 */ });
```

- [ ] **Step 2–4:** Run (FAIL) → implement → run (PASS).
- [ ] **Step 5: Commit** — `feat: event-driven camera and cursor planning`

### Task 14: Motion kit (MVP components)

**Files:**
- Create: `kit/lib/{camera.js,cursor.js,captions.js,titles.js}`, `kit/styles/{tokens-clean.css,stage.css,captions.css}`, `kit/assets/cursor.svg`, `kit/templates/{root.html,scene-capture.html,scene-title.html,end-card.html,transition-mask-wipe.html}`, `kit/README.md`
- Test: `test/kit.test.ts`, `test/kit.slow.test.ts`

**Interfaces:**
- Consumes: Task 13 zoomplan JSON shape; Task 11 `captions.json`; the composition contract in `.agents/skills/vendor/hyperframes/SKILL.md`.
- Produces (browser ESM with JSDoc types; pure functions importable from Node):
  - `cameraTransform(key: CameraKey, stage: { w: number; h: number; scale: number }, viewport: { w: number; h: number }): { scale: number; x: number; y: number }` — translate (px) and scale that put (`key.x`, `key.y`) at the stage centre at `key.zoom`, clamped so the stage edge never enters the frame when zoom > 1.
  - `applyCamera(tl, el, keys: CameraKey[], stage, viewport, offset = 0): void` — one `tl.to(el, { scale, x, y, duration: dur, ease })` per key at `t - offset` (`offset` = scene window start relative to the take).
  - `applyCursor(tl, el, keys: CursorKey[], stage, viewport, offset = 0): void` — eased moves; `down` scales the cursor child to 0.85 and triggers a ripple child; `hide`/`show` tween a child's opacity, never the `.clip`.
  - `groupCaptions(words: TimedWord[], o = { min: 3, max: 5, pause: 0.15 }): Array<{ id: string; start: number; end: number; words: TimedWord[] }>` — breaks after sentence-ending punctuation, at gaps ≥ `pause`, and at `max` words; avoids single-word groups unless a pause isolates the word; `end` = last word's end.
  - `mountCaptions(tl, host, groups, o = { highlight: true }): void` — one group visible at a time, hard hide at group end, active word `color: var(--accent)`.
  - `titleIn(tl, el, preset: "stagger" | "mask" | "scale", at: number): void`.
  - Templates use only local `assets/`, `lib/`, `kit/` paths, `data-var-text` for copy, `var(--…)` tokens from `tokens-clean.css`; `scene-capture.html` takes `data-var-src` (take path) and an inline `<script type="application/json" id="zoomplan">` (filled at author time; no fetch at render). `kit/README.md` documents every function and template variable.

- [ ] **Step 1: Write failing tests**

```ts
test("zoom 1 centred is identity", () => assert.deepEqual(cameraTransform({ t: 0, dur: 0.5, x: 720, y: 450, zoom: 1, ease: "power2.inOut", readable: false }, STAGE, VP), { scale: 1, x: 0, y: 0 }));
test("zoom toward a corner is clamped to the stage edge", () => { /* x 0, y 0, zoom 2 → stage top-left corner stays at the frame's top-left */ });
test("captions break at sentence ends and pauses", () => { /* "Ship it. Then relax now please" with 0.3 s gap after "Then" → first group ends at "it." */ });
test("captions never exceed max", () => { /* 12 evenly spaced words → every group length <= 5 */ });
test("captions cover every word once, in order", () => { /* flatten(groups) deepEqual input */ });
// test/kit.slow.test.ts
test("kit demo project passes hyperframes check", async () => { /* new project; root + scene-capture (2880x1800 ffmpeg testsrc take), scene-title, end-card, captions from a 6-word captions.json → hf check --json reports 0 errors */ });
```

- [ ] **Step 2–4:** Run (FAIL) → implement → run (PASS). Snapshot one frame per template with `hf snapshot`, view them, note issues in the task report.
- [ ] **Step 5: Commit** — `feat: motion kit MVP (stage, camera, cursor, titles, captions, end card, mask wipe)`

### Task 15: `check`, `preview`, `render`

**Files:**
- Create: `src/check/checks.ts`, `src/commands/check.ts`, `src/commands/preview.ts`, `src/commands/render.ts`
- Test: `test/checks.test.ts`, `test/render.slow.test.ts`

**Interfaces:**
- Consumes: Task 10 `clipsInHtml`, `retimePlan`, `Timeline`; Task 13 `CameraKey`; Task 14 `cameraTransform` (for overlap); Task 4 `hf`, `ffprobeJson`, `run`; S3 `WORKERS:`.
- Produces:
  - `Finding { level: "error" | "warn"; check: string; message: string; at?: number }`.
  - `durationMismatch(rootHtml: string, t: Timeline): Finding[]` (root `data-duration` ≠ `t.total` → error).
  - `pendingEdits(rootHtml: string, t: Timeline): Finding[]` (non-empty `retimePlan` → error with count).
  - `unreadableShots(camera: CameraKey[]): Finding[]` (`readable === false` and zoom > 1 → warn at `t`).
  - `captionOverlaps(camera: CameraKey[], events: CaptureEvent[], band: Box, frame: { w: number; h: number }, stage: { w: number; h: number; scale: number }, viewport: { w: number; h: number }): Finding[]` (active event box after camera transform intersects the caption band → warn).
  - `remoteAssets(html: string): Finding[]` (`src`/`href`/`url()` starting `http://`, `https://` or `//` → error).
  - `loudnessIssues(m: { lufs: number; truePeak: number }): Finding[]` (outside −16…−14 → warn; true peak > −1 → error).
  - `freezeStretches(render: string, o = { min: 3, ignoreTail: 2.5 }): Promise<Finding[]>` (`freezedetect=n=0.003:d=<min>`; freezes ending within `ignoreTail` of the end ignored).
  - `demoreel check <name> [--render <file>]`: `hf check --json` (its errors are errors) plus every check whose inputs exist (render-based ones only with `--render`; loudness via `hf audio <render> --json`); prints findings; appends `## demoreel check <ISO timestamp>` and the findings to `REVIEW.md`; exit 1 iff any error.
  - `demoreel preview <name>` → `hf preview` (inherited stdio). `demoreel render <name> [--quality draft|final] [--output <file>]` → `hf render` with S3 workers, then ffprobe; prints path, resolution, fps, duration, audio-stream presence.

- [ ] **Step 1: Write failing tests**

```ts
test("duration mismatch is an error", () => assert.equal(durationMismatch(rootWithDuration(10), tl(12))[0].level, "error"));
test("zero pending edits passes", () => assert.deepEqual(pendingEdits(rootMatching(tl(12)), tl(12)), []));
test("remote assets are errors", () => { assert.equal(remoteAssets('<img src="https://x/y.png">').length, 1); assert.equal(remoteAssets('<script src="lib/gsap.min.js"></script>').length, 0); assert.equal(remoteAssets("background:url(//cdn/x.png)").length, 1); });
test("loudness", () => { assert.deepEqual(loudnessIssues({ lufs: -15, truePeak: -1.5 }), []); assert.equal(loudnessIssues({ lufs: -15, truePeak: -0.2 })[0].level, "error"); });
test("unreadable shot warns with time", () => assert.equal(unreadableShots([{ t: 3, dur: 0.5, x: 0, y: 0, zoom: 1.2, ease: "", readable: false }])[0].at, 3));
test("caption band overlap warns", () => { /* zoom 1; event box at viewport bottom → 1 warn; at top → 0 */ });
// test/render.slow.test.ts
test("freeze detection ignores the end-card tail", async () => { /* ffmpeg: 2 s testsrc + 4 s still + 2 s testsrc + 2 s still → exactly one finding */ });
```

- [ ] **Step 2–4:** Run (FAIL) → implement → run (PASS).
- [ ] **Step 5: Commit** — `feat: check, preview and render commands`

### Task 16: Skills and agent instructions

**Files:**
- Create: `AGENTS.md`, `CLAUDE.md`, `.agents/skills/demoreel/SKILL.md`, `.agents/skills/demoreel/references/{kinds.md,brief-and-story.md,build.md,qa.md}`, `.agents/skills/demoreel-capture/SKILL.md`, `.agents/skills/demoreel-capture/references/{flows.md,exploring-with-chrome.md}`, `.agents/skills/demoreel-audio/SKILL.md`, `.agents/skills/demoreel-audio/references/{voice.md,elevenlabs.md,sound.md}`, `.claude/skills/{demoreel,demoreel-capture,demoreel-audio}` relative symlinks
- Test: `test/skills.test.ts`

**Interfaces:**
- Consumes: every command and flag from Tasks 4–15; `kit/README.md`; vendored HyperFrames skills.
- Produces:
  - `AGENTS.md`: what the workspace is; skills table and project layout (spec §5.1); command table; safety rules from Global Constraints (credentials, `.auth/`, paid calls, no git/publish without authorization, never invent UI or data); "read `.agents/skills/demoreel/SKILL.md` first for any video request". `CLAUDE.md` = `@AGENTS.md` plus the skill slash names.
  - `demoreel/SKILL.md`: the 10-step director workflow of spec §5.7; `references/kinds.md` with pacing defaults (demo 60–120 s, captions on, calm, a new shot every 3–5 s; marketing 30–45 s, hook in the first 2 s, music-forward; launch 15–30 s, kinetic type, cut every 1–2 s; all ≈ 2.2 spoken words/s); links to vendored `hyperframes` references for contract, story, motion and captions rather than restating them; editing rules (run `hf timeline` and `hf history` first, preserve Studio edits).
  - `demoreel-capture/SKILL.md`: source detection; flow rules (role/label/text locators, one action per beat, holds); Claude in Chrome / Chrome DevTools MCP exploration as read-only (spec §5.3); `--dry-run` before recording; auth only through `demoreel login`; demo-data hygiene (no real customer data, no lorem ipsum, clean state).
  - `demoreel-audio/SKILL.md`: engine table (spec §5.5); Kokoro-draft-then-ElevenLabs-final; `--yes` only after the user authorized spend for this film; lexicon; captions; SFX placement; music sources and licensing; mix targets; never open or print keys.

- [ ] **Step 1: Write failing tests**

```ts
test("every demoreel skill has name and description frontmatter", () => { /* .agents/skills/demoreel*/SKILL.md */ });
test("every relative link in skills and AGENTS.md resolves", () => { /* markdown links + backticked paths starting .agents/, kit/, docs/ */ });
test("every `demoreel <cmd>` mentioned exists in COMMANDS", () => { /* /demoreel ([a-z-]+)/g over AGENTS.md + skills */ });
test("skills never instruct reading .env.local or .auth", () => { /* no line matching /(cat|open|read|print|show).*(\.env\.local|\.auth\/)/i */ });
```

- [ ] **Step 2–4:** Run (FAIL) → write the skills → run (PASS).
- [ ] **Step 5: Commit** — `docs: demoreel director, capture and audio skills; AGENTS.md`

### Task 17: End-to-end acceptance

**Files:**
- Create: `fixtures/reference-film/` (root and scene compositions built from kit templates for the sample flow, standing in for agent-authored scenes), `fixtures/reference-film/script/{01-hook,02-create,03-result}.txt`, `test/e2e.slow.test.ts`, `docs/ACCEPTANCE.md`

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Write the failing e2e test** (`DEMOREEL_SLOW=1`; temp `DEMOREEL_HOME`; fixture app via `serveStatic`)

```ts
test("fixture app → narrated demo, keyless and reproducible", async () => {
  delete process.env.ELEVENLABS_API_KEY;
  // new e2e --kind demo; copy reference-film scripts + compositions; capture web --flow sample; zoomplan --flow sample;
  // voice (kokoro); sfx; music --file <ffmpeg-generated 20 s pad>; inline zoomplan + caption groups into compositions;
  // check → 0; render --quality draft twice → a.mp4, b.mp4
  // a.mp4: 1920x1080, has audio, |duration - timeline.total| < 0.05, 30 <= duration <= 45
  // framemd5(a) === framemd5(b)
  // check --render a.mp4 → no error findings
});
```

- [ ] **Step 2:** Run — FAIL; author the reference film from kit templates; run — PASS.
- [ ] **Step 3: Manual acceptance with the agent:** in a fresh Claude Code session in this repo, with `demoreel doctor` passing and Wi-Fi off, prompt: "Make a 30–45 s demo of the app at <fixture URL> for solo founders; the task is creating a project; CTA 'Try it free'. Use the local voice." Record in `docs/ACCEPTANCE.md` the commands the agent ran, whether it stopped for a storyline choice, `check` results, the render path, and the user's verdict after watching. Only if the user supplies a key and authorizes spend: run `demoreel voice e2e --engine elevenlabs --yes`, apply the retime plan, and confirm `check` passes with no scene files restructured.
- [ ] **Step 4:** `npm test && npm run typecheck && npm run test:slow` — all PASS; record the summary in the task report.
- [ ] **Step 5: Commit** — `test: end-to-end MVP acceptance`
