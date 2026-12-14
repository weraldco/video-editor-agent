# demoreel — agent-driven demo & launch video workspace (design)

Date: 2026-12-14 · Status: draft, awaiting approval · Platform: macOS (Apple Silicon)

## 1. Intent

A personal workspace where Claude Code (or Codex) turns an app — given as a URL, screenshots, or a screen recording — into a finished, polished demo, marketing, or launch video. The coding agent is the brain (it runs on the user's existing subscription); the repository supplies **skills** (how to direct, animate, and sync a video) and a **deterministic local CLI** (capture, voice, sound, checks, render). No API key is required for any default path; ElevenLabs is available as an opt-in upgrade.

Modeled on [danilocasim/video-editor](https://github.com/danilocasim/video-editor) (studied 2026-12-14). What we keep and what we change:

| Reference repo | demoreel |
| --- | --- |
| Skills + thin npm wrappers around a pinned HyperFrames CLI | Same pattern, HyperFrames pinned at **0.10.43** (reference pins 0.8.201) |
| Narration, word timings, music, SFX need a paid ElevenLabs key | **Local by default:** Kokoro TTS + Parakeet/whisper alignment, procedural SFX, user-supplied music. **ElevenLabs opt-in** for voice, music and SFX when a key is configured |
| UI capture = hand-written Playwright snippets per film | **Flow files** replayed by a capture command that also writes a **click/typing event log** |
| Cursor, zoom, framing authored by hand per scene | **Motion kit**: auto-zoom, smooth cursor, click ripples, stage, device frames — driven by the event log |
| Web only in practice | Web, mobile web, iOS Simulator, Android, existing footage, screenshots |

## 2. Goals, non-goals, anti-goals

**Goals**
- G1. From a URL (or screenshots, or a recording) plus a one-paragraph brief, the agent produces a 15–120 s video with real UI, motion graphics, narration, word-synced captions, SFX and music — fully offline after setup, no keys.
- G2. Three video kinds with distinct defaults: **demo** (walkthrough, 60–120 s, calm, captions on), **marketing** (30–45 s, hook-led, music-forward), **launch** (15–30 s teaser, kinetic type, optional 3D hero).
- G3. Screen-Studio-grade polish by default: auto zoom-to-action, large smooth cursor, click feedback, clean stage, consistent brand.
- G4. Every render is reproducible: same inputs → same frames. Recapture and re-voice one scene without redoing the rest.
- G5. The user can tweak by chatting, or by hand in the HyperFrames preview/Studio.
- G6. Swappable voice engine: Kokoro (local, default), ElevenLabs (opt-in, paid), the user's own recorded voice — all producing the same timeline artifacts, so switching engines never changes how scenes are built.

**Non-goals (v1)**
- Distribution to other users, Windows/Linux support, npm publishing.
- A GUI of our own. A hosted service. Cloud rendering.
- Local AI music generation (MusicGen weights are non-commercial and heavy on 16 GB).
- Talking-head avatars. Managing ElevenLabs voice cloning (a cloned voice already in the user's ElevenLabs account can be used by its voice ID).
- Remotion, Motion Canvas, Theatre.js, Framer Motion in the render path.

**Anti-goals (failure even if it "works")**
- Invented UI, fake metrics, or fabricated customer data presented as the product.
- Any silent paid call. Any paid provider being required.
- The agent seeing or handling the user's passwords or API keys.
- Non-deterministic renders (timers, unseeded randomness, network fetches at render time).
- Generic "AI slop" look: default gradients, every effect at once, tiny unreadable UI floating in empty space.
- A pile of engines. One renderer (HyperFrames); other libraries only run *inside* it.

## 3. Constraints

- macOS 27 on arm64, 16 GB RAM. Installed: Node 24.18, npm 11, Python 3.14, uv 0.10, FFmpeg/ffprobe 9.0, Chrome, Blender 5.2.2, jq, git, xcrun. Missing: adb, Maestro, sox (not needed — FFmpeg covers synthesis).
- HyperFrames CLI 0.10.43 (Apache-2.0). Verified commands: `init, capture, preview, render, check, snapshot, audio, beats, normalize-audio, media-treatment, timeline, tts (Kokoro-82M, local), transcribe (Parakeet/whisper local, word-level), models, remove-background, doctor`. `tts` outputs audio only (no word timings) → we align with `transcribe`.
- Telemetry off: `HYPERFRAMES_NO_TELEMETRY=1`; skill auto-install off: `HYPERFRAMES_SKIP_SKILLS=1`. HyperFrames' own `heygen`/`cloud` engines are never selected.
- ElevenLabs: official `@elevenlabs/elevenlabs-js` SDK; key only from an exported `ELEVENLABS_API_KEY` or `.env.local` (gitignored). Every uncached ElevenLabs call costs credits.
- Node 24 runs TypeScript with type stripping → CLI is written in `.ts` (erasable syntax only), no build step.
- Licenses: HyperFrames skills Apache-2.0 (keep notices); reference repo MIT (keep notice on ported code: timeline/retime and ElevenLabs scripts); Kokoro Apache-2.0; Parakeet CC-BY-4.0; whisper.cpp MIT; GSAP standard no-charge license (all plugins free); Three.js MIT; Maestro Apache-2.0. Device frames are our own generic SVG/CSS, not Apple/Google marketing assets. ElevenLabs output is governed by the user's ElevenLabs plan terms.

## 4. Approaches considered

| | Approach | Trade-off | Decision |
| --- | --- | --- | --- |
| A | **HyperFrames core** (HTML + GSAP; anime.js v4, Lottie, Three.js via its seek protocol; FFmpeg pre/post; Blender headless for optional 3D clips) | HTML is what agents write most reliably; built-in local TTS/ASR/capture/checks/Studio; young CLI → pin it | **Chosen by user** |
| B | Remotion core (React) | Mature ecosystem, but React build slows agent iteration, no built-in voice/capture, license changes past 3 people | Rejected |
| C | HyperFrames + Remotion for 3D scenes | Two engines, two skill sets, marginal gain over Three.js-in-HyperFrames | Rejected |

Also rejected as engines: Motion Canvas (third engine, weak for screen footage), Theatre.js (manual keyframing editor — little value when the agent writes motion), Framer Motion (not frame-seekable for deterministic render). Blender MCP is allowed for interactive 3D authoring sessions, but the pipeline uses **headless `blender -b --python`** so renders are reproducible.

## 5. Decided design

### 5.1 Repository shape (workspace repo)

```
video-editor-agent/
├── AGENTS.md                      # shared agent instructions (Claude + Codex)
├── CLAUDE.md                      # "@AGENTS.md" + Claude-specific notes
├── .agents/skills/                # canonical skills
│   ├── demoreel/                  # director: brief → story → script → capture → build → QA → render
│   ├── demoreel-capture/          # web, mobile web, iOS, Android, footage, screenshots
│   ├── demoreel-audio/            # voice engines, captions, SFX, music, mix
│   ├── demoreel-3d/               # Three.js hero shots, Blender headless clips (phase 3)
│   └── vendor/hyperframes*/       # upstream HyperFrames skills matching 0.10.43 (+ lock + notices)
├── .claude/skills/                # relative symlinks → .agents/skills/*
├── src/                           # demoreel CLI (TypeScript, Node 24 type stripping)
│   ├── cli.ts                     # command router (node:util parseArgs)
│   ├── commands/                  # doctor, new, login, capture, ingest, shots, brand, voice, sfx, music, zoomplan, check, preview, render, export
│   ├── engines/voice/             # kokoro.ts, elevenlabs.ts, recorded.ts — one interface
│   └── lib/                       # pure, unit-tested logic (align, timeline, zoomplan, flow schema, events, ffmpeg helpers)
├── kit/                           # motion kit: HyperFrames-compatible components copied into projects
├── library/                       # local asset library (gitignored content): music/, sfx/ (generated), fonts/
├── fixtures/sample-app/           # tiny static web app for end-to-end tests
├── test/
├── .env.example                   # optional preferences + optional ELEVENLABS_API_KEY= (empty)
└── videos/                        # all films; gitignored
    └── <name>/
        ├── demo.yaml              # project config (kind, aspect, fps, voice engine/id, brand, app source)
        ├── BRIEF.md HOOKS.md STORYLINES.md SPEC.md REVIEW.md
        ├── flows/*.yaml           # capture flows
        ├── script/NN-scene.txt    # one narration file per scene (+ lexicon.yaml)
        ├── index.html compositions/ assets/{ui,vo,audio,fonts,brand}/
        ├── .auth/                 # saved browser session (gitignored, never read by the agent)
        └── renders/
```

`demoreel` is exposed globally with `npm link`. Videos live in this workspace; `demo.yaml` `app.repo` may point at the app's own repository so the agent can read real labels, colors, and copy.

### 5.2 CLI commands

All commands take a video name, write only inside `videos/<name>/` (or `library/`), print a human summary, and support `--json` for the agent.

| Command | Does | Phase |
| --- | --- | --- |
| `doctor [--fix]` | Checks Node, FFmpeg, Chrome, pinned HyperFrames, Playwright Chromium, Python venv with Kokoro deps, Parakeet model; optional: ElevenLabs key *present* (never printed), xcrun simctl, adb, Maestro, Blender. `--fix` installs missing pieces after a per-item confirmation (brew / uv / `hyperframes models install parakeet`). | 1 |
| `new <name> --kind demo\|marketing\|launch [--aspect 16:9\|9:16\|1:1] [--app <url-or-path>]` | `hyperframes init` (pinned, non-interactive), adds folders, `demo.yaml`, copies kit, vendors GSAP locally. Refuses existing names. | 1 |
| `login <name> --url <url>` | Opens a headed Chromium; the user signs in; saves Playwright `storageState` to `.auth/`. | 1 |
| `capture web <name> --flow <file> [--dry-run] [--device iphone-15]` | Replays a flow, records high-res video + per-step screenshots + `events.json`. `--dry-run` validates selectors headless without recording. `--device` = mobile-web emulation. | 1 |
| `voice <name> [--engine kokoro\|elevenlabs] [--voice <id>] [--model] [--speed] [--only <scene>]` | Per-scene narration → word timings → `assets/vo/` timeline, captions, audio tags, retime plan. Cached by hash. | 1 |
| `voices [--engine elevenlabs] [--search <q>] [--samples]` | Kokoro: render a 5 s sample per English voice locally. ElevenLabs: list voices on the user's account (free API call). | 1 |
| `sfx [--regen]` | Generates the procedural SFX pack into `library/sfx/` (FFmpeg lavfi synthesis, seeded, 2–3 variants each): click, tap, soft-pop, whoosh, swoosh-up, type-tick, success. | 1 |
| `sfx gen <name> "<prompt>" --engine elevenlabs [--seconds]` | Opt-in ElevenLabs sound effect into `assets/audio/`. | 1 |
| `music <name> --file <path>` | Imports a track, trims/loops to film length + 3 s, normalizes, runs `hyperframes beats`. | 1 |
| `music gen <name> "<prompt>" --engine elevenlabs [--seconds]` | Opt-in ElevenLabs music bed, then same trim/normalize/beats. | 1 |
| `zoomplan <name> --events <file>` | Turns an event log into camera + cursor keyframe JSON consumed by the kit. | 1 |
| `check <name>` | `hyperframes check --json` + our checks (see 5.8); appends findings to `REVIEW.md`. | 1 |
| `preview <name>` / `render <name> [--quality draft\|final]` | Pinned HyperFrames wrappers. | 1 |
| `export <name> --gif [--from --to] --poster --mp4-web` | FFmpeg derivatives from a render: README GIF (palettegen), poster PNG, web-optimized MP4. | 2 |
| `ingest <name> <video>` | Normalize to CFR H.264; detect idle stretches (`freezedetect`), cuts (`scdet`), silence; transcribe if speech; write `<stem>.analysis.json` with suggested speed-ramps and chapters. | 2 |
| `shots <name> <images…>` | Import screenshots, classify device by aspect ratio, normalize, write metadata. | 2 |
| `brand <name> --from <url\|repo>` | Extract palette, fonts (with files where licensed), logo → `assets/brand/brand.json`. | 2 |
| `capture ios\|android <name> --flow <maestro.yaml>` | Clean status bar (`simctl status_bar override` / Android demo mode), record (`simctl io recordVideo` / `adb screenrecord`), drive with Maestro, derive taps for the event log where possible. | 2 |
| `voice <name> --engine recorded` | Record the user's own narration per scene (FFmpeg avfoundation), auto-trim, align to script. | 2 |
| `blender <name> --template <id>` | Headless Blender render of a 3D hero (device turntable with screen texture) → alpha video. | 3 |

### 5.3 Capture: flows and event log

**Flow file** (`videos/<name>/flows/<id>.yaml`):

```yaml
app: http://localhost:3000        # or a public URL
viewport: { width: 1440, height: 900, scale: 2 }
auth: .auth/state.json            # optional, from `demoreel login`
clean:                            # CSS selectors hidden before recording
  - "#cookie-banner"
  - "[data-devtools]"
steps:
  - goto: /dashboard
  - hold: 0.8
  - mark: 02-problem              # ties the following steps to a script scene
  - click: { role: button, name: "New project" }
  - type: { label: "Project name", text: "Launch week", cps: 14 }
  - press: Enter
  - waitFor: { text: "Launch week" }
  - hold: 1.2
  - scroll: { to: "#activity", duration: 0.8 }
```

Locators prefer role/label/text (Playwright semantics) over CSS. Typing uses a human cadence. Each action is followed by a minimum still hold (default 0.8 s) so editors and voice have room.

**Outputs** under `assets/ui/<flow-id>/`: `take.mp4` (CFR 60 fps, H.264, CRF ≤ 18, at viewport × scale), `step-NN.png` (full-res still after each step), `events.json`:

```json
{ "viewport": {"w":1440,"h":900,"scale":2}, "fps": 60,
  "events": [
    {"t": 1.62, "type": "click", "scene": "02-problem", "point": {"x": 1210, "y": 88},
     "box": {"x": 1150, "y": 70, "w": 132, "h": 36}, "label": "New project"},
    {"t": 2.40, "type": "type", "box": {"x": 400, "y": 300, "w": 480, "h": 40}, "text": "Launch week", "end": 3.19}
  ] }
```

The real OS cursor is hidden in the recording; the kit draws a synthetic cursor from the event log, so cursor motion is smooth and re-timable.

**Recording mechanism:** must deliver sharp 2× frames. Playwright's built-in `recordVideo` is low bitrate, so the default is CDP screencast frames (or equivalent) assembled by FFmpeg at their timestamps. **Spike S1** confirms quality and timing accuracy before building on it.

**Claude in Chrome's role:** exploration, not recording. The agent uses it (or the Chrome DevTools MCP) to walk the app, find stable labels/roles, and draft the flow; then `capture web --dry-run` proves the flow headless; then the real take is recorded by Playwright. Because Claude in Chrome runs in the user's real browser profile, it is read-only exploration: no form submissions or destructive clicks unless the user asks.

**Auth rule:** only `demoreel login` (user types their own password in a headed window). The agent never asks for, types, reads or prints credentials or `.auth/` contents.

### 5.4 Other sources

- **Existing footage** (`ingest`): normalized copy plus an analysis file; the agent uses it to cut dead time, speed-ramp idle stretches (2–4×), and pick punch-in moments by looking at extracted frames. No automatic cursor detection in v1; the agent may place zoom targets manually from frames.
- **Screenshots** (`shots`): each becomes a "still scene" — device frame or browser stage, slow push-in toward a region the agent chose by viewing the image, optional layered parallax (UI card lifted off the screenshot), annotated callouts. The agent must view every screenshot before using it.
- **Mobile native** (phase 2): iOS Simulator via `xcrun simctl` + Maestro; Android via `adb` + Maestro. Event logs for native apps come from Maestro's debug output if it exposes tap coordinates and times (**Spike S4**); otherwise mobile scenes use agent-placed zoom targets.

### 5.5 Voice, captions, sound

**One voice-engine interface.** Each engine takes a scene's spoken text and returns `{ audio file, duration, words[{text,start,end}] }`. Everything after that (scene layout, timeline, captions, audio tags, retime plan) is shared, so switching engines never changes how scenes are built.

| Engine | Default? | Where word timings come from | Cost |
| --- | --- | --- | --- |
| `kokoro` | **yes** | `hyperframes tts` → `hyperframes transcribe` → align to script | free, local |
| `elevenlabs` | opt-in | ElevenLabs `convertWithTimestamps` character alignment → words (ported from reference) | paid credits |
| `recorded` (phase 2) | opt-in | user's mic take → `transcribe` → align to script | free, local |

**Pipeline** (`demoreel voice`), per scene in `script/`:
1. Apply `script/lexicon.yaml` (spoken substitutions, e.g. `SaaS: sass`) to the spoken text only; captions keep the written form. (ElevenLabs may also use its own pronunciation features; lexicon still applies.)
2. Engine produces audio + words. For local engines, **align** recognized words to the script's words (sequence alignment tolerant of numbers/punctuation/casing): output words carry the script's spelling and the ASR timing; unmatched words get interpolated times; report alignment confidence and flag a scene below threshold.
3. Lay scenes end to end with lead/gap/end-hold rules, then write the same artifacts as the reference repo so its proven sync method carries over: `timeline.json`, `captions.json`, `audio.html`, `retime.plan.json` (port of the reference's MIT `timeline.mjs` logic, notice retained).

Cache key: hash(engine, spoken text, voice, model, speed, CLI version). `--only` forces re-takes. Switching engine or voice re-voices all scenes.

**ElevenLabs rules** (enforced in the audio skill and the CLI):
- Key only from exported `ELEVENLABS_API_KEY` or `.env.local`; the agent never opens, prints, or copies it, and `doctor` reports only "present / absent".
- The engine is used only when `demo.yaml` sets `voice.engine: elevenlabs` or `--engine elevenlabs` is passed. No automatic fallback from Kokoro to ElevenLabs, or the reverse; a failed paid call stops with a clear message.
- Before any uncached paid generation the CLI prints the character count and scenes it will send and requires `--yes` (the agent asks the user first unless they already authorized paid generation for this film).
- Defaults carried from the reference: voice George (`JBFqnCBsd6RMkjVDRZzb`), model `eleven_v4`; overridable per project.
- Recommended workflow: draft and time the whole film with Kokoro (free), then switch to ElevenLabs for the final voice — the scene structure survives the swap; only anchors shift.

**Captions:** word-highlight captions built from `captions.json` (3–5 words per group, break at sentence ends and pauses ≥ 150 ms), kept clear of the hero UI; on by default for demo and vertical, optional otherwise.

**SFX:** generated pack in `library/sfx/` (license-free, deterministic) by default; ElevenLabs SFX opt-in per sound. Effects only on visible causes: a click sound on each cursor click, whoosh only on big camera moves or cuts, type ticks under typing; peak one frame after the visual.

**Music:** user's own file or a track from `library/music/` (user-curated, e.g. CC0 / Pixabay-licensed downloads), or opt-in ElevenLabs music generation. The director skill never downloads unlicensed audio. Bed ducks under speech (from the timeline), lifts in silent payoff scenes. If no music is available, the film ships without music and says so.

**Mix target:** integrated −16 to −14 LUFS, true peak ≤ −1 dBTP, verified with `hyperframes audio`.

### 5.6 Motion kit (`kit/`)

Deterministic, HyperFrames-contract-compliant components (GSAP timelines, registered per composition, no timers/randomness). Copied into each project on `new` so projects stay self-contained and editable.

| Component | What it does |
| --- | --- |
| `stage` | Screen on a branded backdrop: rounded window, soft shadow, optional browser chrome; padding scales with aspect. |
| `camera` | Applies `zoomplan` keyframes: zoom to the active element's box on click/type, hold, ease out on navigation; max zoom 2×; never zooms so little that UI text drops below 26 px at 1080p, or so far that the active element is cropped. |
| `cursor` | Large (4–7% of frame height) synthetic cursor following event points on eased curves; press squash + ripple on click; hides during typing. |
| `spotlight` / `callout` | Dim everything except a box; label/arrow callouts anchored to event boxes. |
| `device` | Generic phone/tablet/laptop frames (own SVG). Product UI is never tilted in 3D except inside `three-hero`. |
| `titles` | Kinetic type presets (word stagger, mask reveal, scale-in), fitted with `fitTextFontSize`. |
| `captions` | Word-highlight caption groups. |
| `transitions` | Overlay transitions on short hosts: mask wipe, zoom-through, whip blur (via media-treatment). |
| `end-card` | Logo, one-line promise, CTA, URL; lands on the last spoken word. |
| `three-hero` (phase 3) | Vanilla Three.js scene (laptop/phone with video screen texture, camera orbit) driven by the `hf-seek` protocol. React Three Fiber only via an optional per-project esbuild bundle. |

**Style presets** (3 to start): `clean` (light, neutral), `midnight` (dark, saturated accent), `bold` (poster type, high contrast). Brand colors/fonts override preset tokens via CSS variables. Each kind (demo/marketing/launch) maps to pacing defaults: scene length, words-per-scene budget, cut frequency, music presence.

Animation libraries allowed inside compositions: GSAP (primary, vendored locally), anime.js v4 (`window.__hfAnime`), Lottie (`window.__hfLottie`), Three.js (seek protocol). Nothing loads from a CDN at render time.

### 5.7 Director skill (the agent's workflow)

`demoreel` skill, read first for any video request:

1. **Intake.** Detect sources (URL / screenshots / video / app repo). Read `demo.yaml` or create the project. Ask only for missing essentials: kind, audience, the one task to show, CTA, length, aspect, voice (none / Kokoro / ElevenLabs).
2. **Brief** → `BRIEF.md`. **Hooks** → `HOOKS.md` (5, keep 2). **Storylines** → `STORYLINES.md` (3 different films). The user picks unless they asked for no stops.
3. **Script** → `script/NN-*.txt` within the kind's word budget (~2.2 words/s) + `lexicon.yaml`.
4. **Capture plan** → flows per scene; explore with Claude in Chrome; `--dry-run`; record. Or ingest footage / import screenshots.
5. **Voice** → `demoreel voice` (Kokoro draft; ElevenLabs final only if chosen and authorized). Listening is the user's; the agent reports alignment metrics, not "it sounds good".
6. **Spec** → `SPEC.md`: per scene window, anchor words with times, shot framing, one hero move per anchor, zoom plan.
7. **Build** → root composition + one composition per scene from kit components; timing anchored to words (picture leads its word by 1–2 frames; clicks land on the verb).
8. **QA** → `demoreel check`, `hyperframes snapshot` at every scene and transition, the agent views the frames, fixes, writes `REVIEW.md`.
9. **Preview** → open the preview; render only on approval or explicit "just give me the file".
10. **Deliver** → render, `ffprobe` verify, `export` derivatives, report paths and checks actually run.

Editing an existing film: read `hyperframes timeline` and `history` first; preserve the user's Studio edits; re-voice or recapture only the affected scenes.

The vendored HyperFrames skills remain the reference for the composition contract, story method, motion rules and captions; demoreel skills reference them rather than duplicate them.

### 5.8 Quality checks (`demoreel check`)

- HyperFrames `check` (lint, runtime, layout, contrast) — errors block render.
- Root duration equals voice timeline total (when voiced); every scene host and VO clip matches the retime plan (0 pending edits).
- Text size: no visible UI/text below 26 px at 1080p-equivalent after camera zoom (computed from zoomplan + element boxes).
- Captions stay inside title-safe and do not overlap the active event box.
- No stretch > 3 s without a new visual change (from the scene timelines/zoomplan).
- Audio: LUFS and true peak in range; voice present where scripted.
- Assets: all local paths, no network URLs, fonts declared.

### 5.9 Configuration

- `.env.local` (optional, gitignored): `ELEVENLABS_API_KEY`, plus preferences `DEMOREEL_VOICE_ENGINE`, `DEMOREEL_VOICE`, `DEMOREEL_TTS_SPEED`, `DEMOREEL_ASR_ENGINE`, `DEMOREEL_STYLE`. Exported shell variables take precedence. The CLI sets `HYPERFRAMES_NO_TELEMETRY=1` and `HYPERFRAMES_SKIP_SKILLS=1` itself.
- Model choice is the agent's, not ours: optionally set `"model"` in `.claude/settings.json` (Claude Code) or `config.toml` (Codex). No model keys anywhere.
- `demo.yaml` per project: `kind, aspect, fps (30 default; 60 for UI-heavy demos), style, voice {engine, id, model, speed}, captions, music, app {url, repo}`.

### 5.10 Testing & verification

- Unit (`node --test`): alignment, timeline/retime, zoomplan, flow schema validation, event log parsing, lexicon, cache keys, ElevenLabs character→word conversion (from recorded fixture responses). Ported reference tests kept.
- Integration: `fixtures/sample-app/` (static HTML app served locally) → `capture web` → `voice` (Kokoro) → a reference composition using kit components → `render --quality draft` → assertions with `ffprobe` (duration, resolution, fps, audio stream) and `hyperframes audio` (loudness).
- Tests never call paid services (ElevenLabs is tested only against saved fixture responses); model downloads happen only via `doctor --fix`.

### 5.11 Phases

- **Phase 0 — spikes (throwaway):** S1 high-res capture (CDP screencast vs alternatives; sharpness at 2×, frame timing vs event log within ±1 frame). S2 Kokoro + transcribe + alignment on 3 scripts (word timing error < 80 ms median). S3 HyperFrames 0.10.43 render of a 60 fps UI video + GSAP camera + Three.js seek scene on 16 GB (render time, memory). S4 (phase 2) Maestro tap telemetry.
- **Phase 1 — MVP:** repo scaffold, vendored HyperFrames skills, `doctor`, `new`, `login`, `capture web`, `voice` (kokoro + elevenlabs), `voices`, `sfx` (+ `sfx gen`), `music` (+ `music gen`), `zoomplan`, `check`, `preview`, `render`; kit: stage, camera, cursor, titles, captions, end-card, one transition; director skill + capture/audio skills; tests.
  **Acceptance:** starting from the fixture app URL and a one-paragraph brief, Claude Code produces a 30–45 s narrated demo with auto-zoom, smooth cursor, word-synced captions, SFX, and a music bed; no network calls after setup; no keys; `check` passes; a second render of the same source is frame-identical. Switching that project to `--engine elevenlabs` (when the user supplies a key and authorizes the spend) re-voices it with no scene-structure changes.
- **Phase 2:** `ingest`, `shots`, `brand`, `capture ios/android`, `voice --engine recorded`, `export`, spotlight/callout/device components, all three style presets.
- **Phase 3:** `three-hero`, `blender` headless templates, multi-aspect variants (a portrait root composition reusing scenes).

## 6. Calls made by Claude (user may override)

1. Tool name `demoreel`; workspace-repo layout with `videos/` inside it, CLI linked globally.
2. TypeScript via Node 24 type stripping, no build step; minimal deps: `playwright`, `yaml`, `@elevenlabs/elevenlabs-js`, pinned `hyperframes` as a local dependency (no per-call `npx` download).
3. Fresh HyperFrames skills matching 0.10.43 rather than the reference repo's 0.8.201 copies; reference code ported only where useful (timeline/retime, ElevenLabs), with its MIT notice.
4. Recording via CDP screencast (pending S1) rather than Playwright `recordVideo`.
5. Synthetic cursor + auto-zoom from event logs, max 2× zoom, 26 px minimum text.
6. Kokoro is the default voice; ElevenLabs is opt-in per project, never an automatic fallback, with a spend confirmation.
7. Music is user-supplied or opt-in ElevenLabs; no bundled bank; SFX generated procedurally by default.
8. 30 fps default, 60 fps for UI-heavy demos.
9. Blender used headless in the pipeline; Blender MCP only for interactive sessions.
10. No git operations (init/commit) without the user's say-so.
11. Vertical (9:16) projects of a web app default to mobile-web capture (`--device`) when the app is responsive; otherwise the desktop take is staged and the camera works in tighter crops.
12. GSAP and Three.js come from npm dependencies and are copied into each project's `lib/` at `new`, so renders never touch a CDN.

## 7. Left to the builder

- Internal module boundaries, error message wording, progress output format.
- Exact JSON schema field names beyond those shown, as long as they are documented in the skill references.
- The alignment algorithm's details (e.g. Needleman–Wunsch vs. diff-based) as long as it meets the S2 accuracy target.
- Which FFmpeg synthesis graphs produce each SFX, as long as they sound clean at −18 LUFS and are seeded.
- Kit component APIs (attributes/variables), within the HyperFrames "keep it editable" rules.
- How `doctor --fix` provisions the Kokoro Python environment (uv-managed Python 3.12 venv recommended, since system Python is 3.14), provided HyperFrames' `tts` is confirmed to use it.
