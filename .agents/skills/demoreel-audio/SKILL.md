---
name: demoreel-audio
description: Use when a demoreel film needs narration, word-synced captions, sound effects, music or audio QA.
---

# Voice and sound

| Engine | Use | Access |
| --- | --- | --- |
| Kokoro + Whisper/Parakeet alignment | Draft and default final | Keyless, offline after setup |
| ElevenLabs | Opt-in paid final | Selected voice, configured key and spend authorization |
| Recorded voice | Future phase | Not implemented |

Start with Kokoro drafts; settle script/edit, then offer ElevenLabs only if desired. Local errors never trigger paid fallback. Never open, print, copy or log .env.local, API key values or .auth/ contents. Doctor reports key presence.

Use [voice](references/voice.md) for scripts, lexicon, cache and captions; [ElevenLabs](references/elevenlabs.md) for opt-in spend; [sound](references/sound.md) for procedural SFX, licensed music and mixing. Listening is the user's verdict, separate from alignment metrics.

Target integrated −16 to −14 LUFS and true peak ≤ −1 dBTP. Sound lands on visible actions and music stays under narration. Measure the rendered mix, not only source clips.
