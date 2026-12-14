# demoreel motion kit

The pieces a demo video is assembled from: a framed stage for captured takes, an event-driven camera and
cursor, word-timed captions, title entrances, an end card and a mask wipe. `demoreel new` copies this
folder into every project as `kit/`; the root composition loads its scripts and styles from there.

Everything follows the HyperFrames contract (`.agents/skills/vendor/hyperframes/SKILL.md`): one paused
timeline per composition, `fromTo` tweens only, nothing timed by script, no fetches at render.

## Scripts (`kit/lib/`)

Classic browser scripts (not modules): HyperFrames scene scripts are classic and must register their
timeline synchronously, so each file adds its functions to `window.DemoReel`. The root composition loads
them in `<head>` after `lib/gsap.min.js`; every scene can then call `DemoReel.*`. Node tests import the same
files for their side effect.

### `camera.js`

- `cameraTransform(key, stage, viewport) → { scale, x, y }` — the translate (frame px) and scale that put
  the key's focus point (`key.x`, `key.y`, viewport CSS px) at the stage centre at `key.zoom`. At zoom ≥ 1
  it is clamped so the stage edge never enters the frame.
  - `stage = { w, h, scale }`: the stage in frame px, and frame px per viewport px (`zoomplan.stage.scale`).
  - `viewport = { w, h }`: the capture viewport (`zoomplan.viewport`).
- `applyCamera(tl, el, keys, stage, viewport, offset = 0)` — one `fromTo` per camera key at
  `key.t - offset`, each from the previous state. `offset` is where the scene starts inside the take
  (the video's `data-media-start`); moves that end before it become the opening state.

### `cursor.js`

- `applyCursor(tl, el, keys, stage, viewport, offset = 0)` — `el` is the `.dr-cursor` root. `move` glides the
  root; `down` scales `.dr-cursor-body` to 0.85 and pulses `.dr-cursor-ripple`; `up` springs back;
  `show`/`hide` fade the body. The root's opacity is never touched. The cursor lives inside the camera
  element, so it zooms with the take; its top-left corner is the arrow's tip.

### `captions.js`

- `groupCaptions(words, o = { min: 3, max: 5, pause: 0.15 }) → [{ id, start, end, words }]` — breaks after
  sentence-ending punctuation and at pauses ≥ `pause`; a longer phrase splits into the fewest, most even
  groups of at most `max` words (12 words → 4 + 4 + 4, never 5 + 5 + 2). Ids are `cg0`, `cg1`, …
- `mountCaptions(tl, host, groups, o = { highlight: true })` — builds one `.dr-caption` per group inside
  `host` (a text-sized scrim on `.dr-caption-line`), shows one group at a time, fades it out after its last
  word and hard-hides it, and marks the spoken word `data-active="true"` (coloured `var(--accent)`). Uses
  `window.__hyperframes.fitTextFontSize` when present (max width 1600 landscape, 900 portrait).

### `titles.js`

- `titleIn(tl, el, preset, at)` — an entrance at scene time `at`: `stagger` (words rise and sharpen; splits
  the text into `.dr-word` spans), `mask` (the line wipes up), `scale` (settles in from 94 %). Call it on an
  element inside a `.clip`, never on the `.clip`.

## Styles (`kit/styles/`)

- `tokens-clean.css` — the only values templates use: `--bg`, `--bg-raised`, `--ink`, `--muted`,
  `--accent`, `--accent-ink`, `--font-display`, `--font-body` (Inter, bundled), `--radius-stage`,
  `--stage-shadow`, `--caption-ink`, `--caption-size`. Rebrand by changing these.
- `stage.css` — `.dr-backdrop`, `.dr-stage`, `.dr-cam`, `.dr-take`, `.dr-cursor*`. No CSS transforms (GSAP
  owns them).
- `captions.css` — `.dr-captions`, `.dr-caption`, `.dr-caption-line`, `.dr-caption-word`; 80–120 px from the
  bottom in landscape, the bottom edge ≥ 672 px up in 9:16.

## Templates (`kit/templates/`)

Copy `root.html` to `index.html` and the scene files it mounts to `compositions/` (same names). Each scene's
host id, `data-composition-id` and timeline key are the same word; element ids are prefixed with it. To use
a scene twice, copy it under a new name and rename that word everywhere in the copy.

| Template | Id | Variables and inputs |
| --- | --- | --- |
| `root.html` | `main` | Scene hosts on lane 1 (title 0–3 s, capture 3–11 s, endcard 11–14 s), the wipe over the first cut on lane 2, captions over the whole film on lane 3. Paste `assets/vo/audio.html` at the `demoreel:audio` marker; set host times from `assets/vo/timeline.json` and raise the root `data-duration` to its `total`. |
| `scene-title.html` | `title` | `headline`, `subhead` (`data-var-text`). |
| `scene-capture.html` | `capture` | `take` (`data-var-src`, e.g. `assets/ui/<flow-id>/take.mp4`); `#capture-take` `data-media-start` (the scene's start inside the take) and `data-duration` (the host's slot); paste `assets/ui/<flow-id>/zoomplan.json` into `#capture-zoomplan`. |
| `end-card.html` | `endcard` | `product`, `tagline`, `cta`, `url`. Real facts only. |
| `transition-mask-wipe.html` | `wipe` | Host at the cut − 0.3 s, 0.6 s long, `z-index` above the scenes. |
| `captions.html` | `captions` | Paste `assets/vo/captions.json` into `#captions-words`; host at 0 s spanning the film; `#captions-layer` `data-duration` equal to it. |

Copy shown in the templates ("Your product, in one line", "example.com") is placeholder text: replace it
with the product's own words, never with invented claims.

## Assets

- `kit/assets/cursor.svg` — the arrow cursor (tip at 2, 2).
