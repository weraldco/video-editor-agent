---
name: demoreel
description: Use when asked to make or edit an app demo, marketing clip or launch video in this demoreel workspace.
---

# Direct a demoreel film

Use real product evidence and narration to set the scene windows. Project [instructions](../../../AGENTS.md) override vendored provider, telemetry and publishing recipes.

1. **Intake:** inspect the supplied URL, screenshots, recording or repo and existing demo.yaml. Ask only for missing essentials: kind, audience, one task, CTA, length, aspect and voice. Create with `demoreel new <name> --kind demo --app <url>`. [Pacing defaults](references/kinds.md) yield to the brief.
2. **Story:** write BRIEF.md, five hooks (keep two) in HOOKS.md, and three different films in STORYLINES.md. The user chooses unless they requested no stops. [Brief and story](references/brief-and-story.md).
3. **Script:** one script/NN-scene.txt per scene plus script/lexicon.yaml, about 2.2 spoken words/s. Preserve written numbers and brand spelling for captions.
4. **Capture:** use [demoreel-capture](../demoreel-capture/SKILL.md); explore, dry-run, then record a flow with scene marks. Existing footage/screenshots require manual local assembly in this phase.
5. **Voice:** use [demoreel-audio](../demoreel-audio/SKILL.md) and `demoreel voice <name>`. Local Kokoro by default; paid finals only when chosen and authorized. Report alignment warnings; the user judges listening quality.
6. **Spec:** write SPEC.md: scene windows, timed anchor words, framing and one hero move per anchor. Run `demoreel zoomplan <name> --flow <flow-id>`. Picture leads its word by one or two frames; clicks land on the verb.
7. **Build:** assemble the [kit](../../../kit/README.md), root plus one composition per scene. [Build reference](references/build.md) covers narration, captions and retiming. Follow upstream [contract](../vendor/hyperframes/SKILL.md), [story](../vendor/hyperframes/references/story.md), [motion](../vendor/hyperframes/references/motion.md) and [captions](../vendor/hyperframes/references/captions.md).
8. **QA:** `demoreel check <name>`, snapshot every scene and transition, view images, fix errors and record REVIEW.md. [QA reference](references/qa.md).
9. **Preview:** `demoreel preview <name>`. Wait for render approval unless the user requested the file, no stops or an acceptance render.
10. **Deliver:** `demoreel render <name> --quality final`, ffprobe the result, `demoreel check <name> --render <file>`, and report paths and actual checks. Derivative export is deferred to phase 2.

For existing films run pinned HyperFrames `timeline --json` and `history` first in the film directory. Preserve Studio edits; re-voice/recapture affected scenes only. Never replace an existing film with fresh templates.
