# Narration and captions

Write script/NN-scene.txt in play order. # after: 0.8 sets a post-scene pause; # silent: 3 sets a silent scene. Put pronunciation mappings in script/lexicon.yaml (written spelling to spoken expansion). Captions keep written numbers, currency and acronyms while speech uses normalized expansions.

`demoreel voices` lists local voices; --samples makes examples. `demoreel voice <name> --engine kokoro --voice af_heart` generates speech; --speed accepts 0.5–2; --only 02-create,03-result limits changes. DEMOREEL_ASR_ENGINE chooses local ASR; Whisper is the measured default.

assets/vo holds cached takes/metadata, timeline.json, captions.json, audio.html and retime.plan.json. Apply the [build/retime procedure](../../demoreel/references/build.md) after script or engine changes. Report low-confidence warnings and inspect word anchors and snapshots. Timing metrics cannot establish listening quality.

Use the kit template and [caption guide](../../vendor/hyperframes/references/captions.md): one layer, sentence-aware groups of 3–5 words where possible, active-word highlights, safe margins and text-sized scrim over bright UI. Check against active controls, especially portrait.
