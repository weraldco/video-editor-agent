# demoreel workspace

This workspace makes local, editable app demo, marketing and launch videos with HyperFrames. For any video request, read [.agents/skills/demoreel/SKILL.md](.agents/skills/demoreel/SKILL.md) first.

For coding tasks, read and follow the canonical workflow before planning or editing:
`/Users/MAC/Projects/PERSONAL/Werald AI Vault/04 Workflows/Global-Development-Workflow.md`.
If it cannot be read, stop before implementation. Preserve unrelated changes and work on an approved feature branch.

## Skills and layout

| Skill | Purpose |
| --- | --- |
| [demoreel](.agents/skills/demoreel/SKILL.md) | Direct a film from intake through delivery |
| [demoreel-capture](.agents/skills/demoreel-capture/SKILL.md) | Explore real UI and record repeatable flows |
| [demoreel-audio](.agents/skills/demoreel-audio/SKILL.md) | Local voice, captions, SFX and music |
| [HyperFrames](.agents/skills/vendor/hyperframes/SKILL.md) | Composition contract and motion |
| [HyperFrames CLI](.agents/skills/vendor/hyperframes-cli/SKILL.md) | Timeline, snapshots, preview and render |

Canonical skills live in `.agents/skills/`; `.claude/skills/` holds relative symlinks. `src/` is the CLI; `kit/` contains editable motion templates; `library/` holds local sound assets; `fixtures/` and `test/` verify the pipeline. Each film lives in `videos/<name>/`: `demo.yaml`, brief/story/spec/review notes, `flows/`, `script/`, `index.html`, `compositions/`, local `assets/`, and `renders/`.

## Commands

Run from this repository after the [setup](README.md). All commands accept `--json`; preview streams the upstream output.

| Command | Use |
| --- | --- |
| `demoreel doctor [--fix] [--yes]` | Verify local tools; fixes need consent |
| `demoreel new <name> --kind demo [--aspect 16:9] [--app <url-or-path>]` | Create a film (also marketing or launch) |
| `demoreel login <name> --url <url>` | User signs in through a headed browser |
| `demoreel capture web <name> --flow <file> [--dry-run] [--device "iPhone 15"] [--force]` | Validate or record UI; force retains the previous take |
| `demoreel zoomplan <name> --flow <flow-id>` | Generate camera and cursor keyframes |
| `demoreel voice <name> [--engine kokoro] [--voice <id>] [--model <id>] [--speed <0.5–2>] [--only a,b]` | Generate narration and timing artifacts |
| `demoreel voices [--engine kokoro] [--search <text>] [--samples]` | List voices or make local samples |
| `demoreel sfx [--regen]` | Make the procedural sound pack |
| `demoreel music <name> --file <path>` | Import a licensed music bed |
| `demoreel check <name> [--render <file>]` | Append findings to REVIEW.md; errors exit 1 |
| `demoreel preview <name> [--port <n>] [--status|--stop]` | Open or manage Studio |
| `demoreel render <name> [--quality draft|final] [--output <file.mp4>]` | Local MP4; final is default |

Paid sound and voice flags are documented in the audio skill. Mobile-native capture, ingest, shots, brand, recorded voice, export derivatives and 3D are deferred; do not present them as implemented commands.

## Guardrails

- Never open, print, copy or log `.env.local`, API key values, or `videos/*/.auth/` contents. Doctor reports key presence only. Authentication is user-operated through login; never ask for passwords.
- Default to Kokoro and local procedural SFX. ElevenLabs is opt-in per film, never a fallback. Pass `--yes` only after explicit authorization of the paid operation for this film.
- Never invent UI, product claims, metrics or customer records. Use the actual product and deliberate, clearly fictional demo data in a permitted test environment.
- Invoke the pinned local `node_modules/.bin/hyperframes` with `HYPERFRAMES_NO_TELEMETRY=1 HYPERFRAMES_SKIP_SKILLS=1 HYPERFRAMES_NO_UPDATE_CHECK=1 HYPERFRAMES_NO_AUTO_INSTALL=1`. These project rules override upstream usage beacons, plugin wrappers, cloud, auth, share and feedback instructions. Do not use unpinned npx or paid/cloud render engines.
- Render assets and fonts are local. Compositions use paused seekable timelines, no timers, clock reads, network or unseeded randomness. See the [kit](kit/README.md).
- Keep film output in `videos/<name>/` and shared assets in `library/`. Names are lowercase kebab-case. No git init, commits, pushes, merges, publishing, dependency additions or external writes without the user's authorization.
- Target 26 px UI text at 1080p, safe captions clear of active controls, integrated −16 to −14 LUFS and true peak ≤ −1 dBTP. View snapshots and report the checks actually run.

## Development checks

`npm test`, `npm run typecheck`, then `npm run test:slow` when changing capture, audio or rendering. Slow tests use local models and a temporary workspace; no paid service calls. See the [phase plan](docs/superpowers/plans/2026-12-14-demoreel-phase0-1.md).
