// Acceptance-only assembly: the deterministic scenes stand in for an agent's authored film.
import assert from "node:assert/strict";
import { copyFileSync, cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stringify } from "yaml";
import { repoRoot, requireVideo, libraryDir } from "../../src/lib/paths.ts";
import { durationOf, run } from "../../src/lib/run.ts";
import type { Timeline } from "../../src/lib/timeline.ts";
import type { EventLog } from "../../src/lib/types.ts";

type Command = (args: string[]) => Promise<any>;

export async function buildReferenceFilm(name: string, app: string, command: Command): Promise<Timeline> {
  const dir = requireVideo(name);
  const fixture = join(repoRoot(), "fixtures/reference-film");
  cpSync(join(fixture, "script"), join(dir, "script"), { recursive: true });
  copyFileSync(join(fixture, "BRIEF.md"), join(dir, "BRIEF.md"));
  await command(["voice", name, "--engine", "kokoro", "--voice", "af_heart", "--speed", "0.95"]);
  const timeline = JSON.parse(readFileSync(join(dir, "assets/vo/timeline.json"), "utf8")) as Timeline;
  const create = timeline.scenes[1];
  const flow = {
    app,
    viewport: { width: 1440, height: 900, scale: 2 },
    clean: ["#cookie-banner"],
    steps: [
      { goto: "/" }, { hold: 1.2 }, { mark: "02-create" },
      { click: { role: "button", name: "New project" } },
      { hold: 1.2 },
      { type: { label: "Project name", text: "Launch week", cps: 8 } },
      { hold: 1.2 }, { press: "Enter" },
      { waitFor: { text: "Launch week" } },
      { hover: { text: "Launch week" } },
      // Hold the real result so the shot never overruns its recorded source.
      { hold: create.window.duration + 1 },
    ],
  };
  writeFileSync(join(dir, "flows/sample.yaml"), stringify(flow));
  await command(["capture", "web", name, "--flow", "sample", "--dry-run"]);
  await command(["capture", "web", name, "--flow", "sample"]);
  await command(["zoomplan", name, "--flow", "sample"]);
  await command(["sfx"]);
  const pad = join(dir, "assets/audio/pad-source.wav");
  const synth = await run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "aevalsrc=0.08*(sin(2*PI*130.81*t)+0.5*sin(2*PI*164.81*t)+0.3*sin(2*PI*196*t))*(0.7+0.3*sin(2*PI*0.25*t)):s=44100:d=20", pad]);
  assert.equal(synth.code, 0, synth.stderr);
  await command(["music", name, "--file", pad]);

  const log = JSON.parse(readFileSync(join(dir, "assets/ui/sample/events.json"), "utf8")) as EventLog;
  const click = log.events.find(e => e.type === "click")!;
  const select = create.words.find(w => /^Select$/i.test(w.text))!;
  const offset = Math.max(0, click.t - (select.start - create.window.start));
  assert.ok(log.duration >= offset + create.window.duration, "take covers the full capture scene");
  const plan = readFileSync(join(dir, "assets/ui/sample/zoomplan.json"), "utf8");
  for (const scene of timeline.scenes) {
    const text = readFileSync(join(fixture, "compositions", `${scene.id}.html`), "utf8")
      .replaceAll("__WINDOW__", String(scene.window.duration))
      .replaceAll("__OFFSET__", String(offset))
      .replaceAll("__ZOOMPLAN__", plan);
    writeFileSync(join(dir, "compositions", `${scene.id}.html`), text);
  }
  for (const file of ["captions", "transition-mask-wipe"]) {
    writeFileSync(join(dir, "compositions", `${file}.html`), readFileSync(join(fixture, "compositions", `${file}.html`), "utf8")
      .replaceAll("__TOTAL__", String(timeline.total)).replaceAll("__WORDS__", JSON.stringify(timeline.words)));
  }
  const hosts = timeline.scenes.map(s => `<div id="scene-${s.id}" data-composition-id="scene-${s.id}" data-composition-src="compositions/${s.id}.html" data-start="${s.window.start}" data-duration="${s.window.duration}" data-track-index="1" data-track-kind="graphics" data-width="1920" data-height="1080"></div>`);
  hosts.push(`<div id="wipe" data-composition-id="wipe" data-composition-src="compositions/transition-mask-wipe.html" data-start="${create.window.start - 0.3}" data-duration="0.6" data-track-index="2" data-track-kind="graphics" data-width="1920" data-height="1080" style="z-index:10"></div>`);
  hosts.push(`<div id="captions" data-composition-id="captions" data-composition-src="compositions/captions.html" data-start="0" data-duration="${timeline.total}" data-track-index="3" data-track-kind="captions" data-width="1920" data-height="1080" style="z-index:20"></div>`);
  const sfx = [];
  for (const [i, [kind, at]] of ([
    ["whoosh", create.window.start - 0.3],
    ["click", create.window.start + click.t - offset],
    ["success", create.window.start + log.events.find(e => e.type === "press")!.t - offset],
  ] as const).entries()) {
    const file = `${kind}-1.wav`;
    copyFileSync(join(libraryDir("sfx"), file), join(dir, "assets/audio", file));
    sfx.push(`<audio id="sfx-${i}" class="clip" src="assets/audio/${file}" data-start="${at}" data-duration="${await durationOf(join(dir, "assets/audio", file))}" data-track-index="22" data-volume="0.25"></audio>`);
  }
  // Level delivery copies, preserving the voice cache and timing artifacts. A gain-only boost
  // clips Kokoro's transients before its integrated level reaches the web mix target.
  let audio = readFileSync(join(dir, "assets/vo/audio.html"), "utf8");
  for (const scene of timeline.scenes) {
    if (!scene.audio) continue;
    const mixed = `assets/audio/${scene.id}.voice.wav`;
    const normalized = await run("ffmpeg", ["-y", "-v", "error", "-i", join(dir, scene.audio),
      "-af", "loudnorm=I=-14.5:TP=-2:LRA=7", "-ar", "48000", "-c:a", "pcm_s16le", join(dir, mixed)]);
    assert.equal(normalized.code, 0, normalized.stderr);
    audio = audio.replace(`src="${scene.audio}"`, `src="${mixed}"`);
  }
  // HyperFrames copies mono VO at full amplitude to both stereo channels (+3 LU).
  // Preserve its measured loudness with equal-power centre gain in the delivery mix.
  audio = audio.replaceAll('data-volume="1"', `data-volume="${Math.SQRT1_2.toFixed(6)}"`);
  writeFileSync(join(dir, "index.html"), readFileSync(join(fixture, "index.html"), "utf8")
    .replaceAll("__TOTAL__", String(timeline.total)).replace("__HOSTS__", hosts.join("\n"))
    .replace("__AUDIO__", audio + "\n" + sfx.join("\n")));
  // Regenerate the retime plan from the authored hosts; a complete assembly needs no edits.
  const cached = await command(["voice", name, "--engine", "kokoro", "--voice", "af_heart", "--speed", "0.95"]);
  assert.ok(cached.scenes.every((s: { status: string }) => s.status === "cached"));
  assert.equal(cached.edits, 0);
  return timeline;
}
