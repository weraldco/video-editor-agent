# demoreel

An agent-directed, local pipeline for narrated app demos, marketing clips and launch videos. Capture real web UI, generate local voice and word timings, assemble editable HyperFrames scenes, then check and render an MP4. macOS Apple Silicon; Node >=24.18.

## Setup

```sh
npm install
npm link
demoreel doctor
```

Run `npm link` yourself from this repository to expose the CLI globally. Without a global link, use `./bin/demoreel.mjs` in place of `demoreel`. Missing tools/models can be installed with `demoreel doctor --fix` after reviewing each prompt. FFmpeg, Chromium and the local Kokoro/ASR models must be installed before offline work. No API key is required. ElevenLabs is optional and requires explicit spend authorization.

Open this workspace in Codex or Claude Code and ask for a video. Start with the [director skill](.agents/skills/demoreel/SKILL.md); see [agent instructions](AGENTS.md) for supported commands and safety rules, and the [motion kit](kit/README.md) for editable templates.

```sh
npm test
npm run typecheck
npm run test:slow
```

The slow suite records the fixture app, generates local speech and renders video. Models are provisioned separately; tests never use paid services. Videos and local assets are gitignored. Native mobile capture, additional style presets, derivatives and 3D remain later-phase work.
