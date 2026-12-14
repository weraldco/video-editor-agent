# S2 — local voice and word timings (findings)

Date: 2026-12-14 · HyperFrames 0.10.43 · Kokoro-82M (kokoro-onnx) · whisper.cpp `small.en` · Parakeet `parakeet-tdt-0.6b-v3-int8` · macOS arm64, 16 GB. Spike code: `spikes/s2/` (throwaway).

## Provisioning

`hyperframes tts` fails until Kokoro's Python packages exist; its error names `HYPERFRAMES_PYTHON`. System Python is 3.14, so a uv-managed 3.12 venv is used.

PROVISION: uv venv --python 3.12 ~/.demoreel/kokoro-venv
PROVISION: VIRTUAL_ENV=~/.demoreel/kokoro-venv uv pip install kokoro-onnx soundfile
PROVISION: env HYPERFRAMES_PYTHON=~/.demoreel/kokoro-venv/bin/python on every `hyperframes tts` call
PROVISION: first `tts` call downloads the Kokoro model (~30 s); `hyperframes models install parakeet` downloads Parakeet (~640 MB) and installs the sherpa-onnx runtime

Probe for `doctor`: `hyperframes models list --json` → `models[]` with `{ engine, model, installed }` for `kokoro`, `parakeet`, `whisper`; Kokoro deps are present iff `"$HYPERFRAMES_PYTHON" -c "import kokoro_onnx, soundfile"` exits 0.

## Output shapes

TRANSCRIPT_SHAPE: `hyperframes transcribe <file> --engine <e> --dir <dir> --json` prints `{ ok, engine, model, wordCount, durationSeconds, transcriptPath }`; `transcriptPath` = `<dir>/transcript.json`, an array of `{ id: "w0", text, start, end }` (seconds; punctuation attached to words, e.g. "Spike.").

`hyperframes tts --text-file <f> --voice <id> --speed <n> -o <out.wav> --json` prints `{ ok, voice, speed, lang, durationSeconds, outputPath }`.
`hyperframes tts --list --json` prints `[{ id, label, language, gender, defaultLang }]`; English voices: `language` starts with `en-` (af_heart, af_nova, af_sky, am_adam, am_michael, bf_emma, bf_isabella, bm_george).

## Measurements (3 scripts × 2 voices)

Kokoro speed: 1.6–1.9× real time (6–9 s of audio in 3.8–4.8 s).

| Script | Voice | Recall whisper / parakeet | Engine start-time disagreement (median) | Onset error vs silence-detected speech starts, whisper / parakeet (mean) |
| --- | --- | --- | --- | --- |
| a (plain prose) | af_heart | 1.00 / 1.00 | 0.08 s | 14 / 41 ms |
| a | am_michael | 1.00 / 1.00 | 0.11 s | (noisy*) |
| b ($49, SaaS, 3×, 92%) | af_heart | 0.89 / 0.89 | 0.10 s | 74 / 99 ms |
| b | am_michael | 0.89 / 0.72 | 0.24 s | (noisy*) |
| c (Supabase, Figma, Vercel) | af_heart | 0.87 / 0.87 | 0.16 s | 64 / 39 ms |
| c | am_michael | 0.87 / 0.80 | 0.15 s | (noisy*) |

\* Silence detection also fires on pauses inside words (stop consonants) for this voice, so its "onset error" is not a valid measurement.

Recognition misses are brand names and acronyms ("Superbase", "Versal", "Saw S", whisper heard "$1.49"). Script alignment (Task 9) keeps the written spelling and interpolates these; the lexicon fixes pronunciation.

The plan's proxy target (engine disagreement < 0.08 s median) was **not met**. Against silence-detected onsets, whisper on `af_heart` is within 14–74 ms on average.

ASR_DEFAULT: whisper

## Consequences for the build

- Use whisper `small.en` as the default for Kokoro takes in English (fewer recall losses than Parakeet on the male voice, better onsets on `af_heart`); Parakeet stays available via `DEMOREEL_ASR_ENGINE`.
- **Onset snap (new, small):** after alignment, a word that starts within 150 ms of a silence-detected speech onset (`silencedetect=noise=-38dB:d=0.12`, `silence_end` times) snaps its `start` to that onset. These are the phrase-initial words that titles and cuts anchor to. Implemented inside the Kokoro engine (Task 11), not in the shared alignment.
- Default voice stays `af_heart`; the user should listen to `spikes/s2/out/b-captions.mp4` (soft subtitle track, shown in QuickTime) to judge sync by ear.
- This FFmpeg build has **no libass** (`subtitles` filter missing): never burn captions with FFmpeg; captions are HTML in compositions anyway.
