# SFX, music and mix

`demoreel sfx` creates seeded click/tap/soft-pop/whoosh/swoosh-up/type-tick/success variants in library/sfx. Copy choices into film assets/audio. Clicks land on pointer-down, subtle ticks on typing, success on the visible result, a whoosh on meaningful transitions. Avoid sound on every decoration.

`demoreel music <name> --file <path>` imports a user-supplied licensed bed. Keep source/licensing notes with the film. Public domain/CC0 or properly licensed tracks are suitable; satisfy attribution terms. No bundled bank or default paid generation. A fixture acceptance test can use a local FFmpeg pad.

Import trims/loops to film plus tail, normalizes and attempts beats. Paste the music tag from audio.html after voice generation: it ducks under voice and fades at the end. Add timed SFX on separate lanes, lower gain as needed. `demoreel check <name> --render <file>` measures the final mix; target integrated −16 to −14 LUFS and true peak ≤ −1 dBTP. Normalized individual assets do not guarantee a compliant mix.
