# Assemble and retime

Read the [kit](../../../../kit/README.md) and [composition format](../../vendor/hyperframes/references/format.md). New projects contain local GSAP, fonts and kit. Copy templates into root/compositions and rename IDs and timeline keys together. Root scene hosts use `scene-<script-id>`; their data-composition-id and scene timeline key must match the host ID.

After voice generation assets/vo/timeline.json is authoritative: root duration = total; scene host start/duration = window.start/window.duration. Scene files last their host windows. Paste assets/vo/audio.html for VO and music. For existing clips inspect retime.plan.json, raise root duration first and run pinned HyperFrames `timeline apply <plan-file> --json`. Inspect the result, regenerate the plan with voice and require zero pending edits. Retime cannot create missing hosts; author those explicitly.

Set capture data-media-start to the scene's offset inside the take and duration to its visual window. Inline the real zoomplan.json; camera/cursor APIs use that same take-time offset. Align narration with real actions through trims/holds and timing, never invented product behavior. The one captions host spans the film and inlines assets/vo/captions.json.

Use literal local font/media paths. Register paused GSAP timelines synchronously on window.__timelines. Use seekable fromTo animations; keep clipping wrappers free of transforms. No network, clock, timers or random effects at render.
