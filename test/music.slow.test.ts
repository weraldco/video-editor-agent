import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { importMusic } from "../src/audio/music.ts";
import { generateMusic, type ElevenLabsSoundLike } from "../src/audio/elevenlabs-sound.ts";
import { defaultsFor, writeConfig } from "../src/lib/config.ts";
import { durationOf, run } from "../src/lib/run.ts";
import { PaidCallNotConfirmed } from "../src/voice/pipeline.ts";
import { cli, freshHome, slow } from "./helpers.ts";

const home = freshHome();
let n = 0;

async function project(total?: number): Promise<string> {
  const name = `m${++n}`;
  const dir = join(home, "videos", name);
  mkdirSync(join(dir, "assets/vo"), { recursive: true });
  writeFileSync(join(dir, "index.html"), `<div id="root" data-composition-id="main" data-start="0" data-duration="10"></div>`);
  await writeConfig(name, defaultsFor("demo", "16:9"));
  if (total !== undefined) writeFileSync(join(dir, "assets/vo/timeline.json"), JSON.stringify({ total, scenes: [], words: [] }));
  return name;
}

async function sine(seconds: number): Promise<string> {
  const file = join(mkdtempSync(join(tmpdir(), "dr-src-")), "src.wav");
  await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", `sine=frequency=220:duration=${seconds}`, file]);
  return file;
}

test("music loops to timeline total + 3", slow, async () => {
  const name = await project(12);
  const r = await importMusic(name, await sine(5));
  assert.equal(r.path, join(home, "videos", name, "assets/audio/bgm.mp3"));
  const d = await durationOf(r.path);
  assert.ok(Math.abs(d - 15) <= 0.05, `duration ${d}`);
  assert.ok(Math.abs(r.duration - 15) <= 0.05, `reported ${r.duration}`);
});

test("music --seconds overrides the timeline, and without either keeps the source length", slow, async () => {
  const a = await importMusic(await project(12), await sine(5), { seconds: 7 });
  assert.ok(Math.abs((await durationOf(a.path)) - 7) <= 0.05);
  const b = await importMusic(await project(), await sine(4));
  assert.ok(Math.abs((await durationOf(b.path)) - 4) <= 0.05);
});

test("music is normalized near -16 LUFS and fades out", slow, async () => {
  const r = await importMusic(await project(12), await sine(5));
  const loud = await run("ffmpeg", ["-hide_banner", "-nostats", "-i", r.path, "-af", "ebur128", "-f", "null", "-"]);
  const lufs = Number(loud.stderr.match(/Integrated loudness:\s*\n\s*I:\s*(-?[\d.]+) LUFS/)?.[1]);
  assert.ok(Math.abs(lufs - -16) <= 1.5, `integrated ${lufs} LUFS`);
  const tail = await run("ffmpeg", ["-hide_banner", "-nostats", "-sseof", "-0.2", "-i", r.path, "-af", "volumedetect", "-f", "null", "-"]);
  const tailMax = Number(tail.stderr.match(/max_volume: (-?[\d.]+) dB/)?.[1]);
  assert.ok(tailMax < -20, `last 0.2 s peaks at ${tailMax} dB`);
});

test("music gen without --yes refuses", slow, async () => {
  const name = await project(12);
  const prev = process.env.ELEVENLABS_API_KEY;
  process.env.ELEVENLABS_API_KEY = "dummy-not-a-real-key";
  try {
    let calls = 0;
    const client: ElevenLabsSoundLike = {
      music: { compose: async () => { calls++; return new Response("x").body!; } },
      textToSoundEffects: { convert: async () => { calls++; return new Response("x").body!; } },
    };
    const err = await generateMusic(name, "calm synth pulse", { yes: false, client }).catch((e) => e);
    assert.ok(err instanceof PaidCallNotConfirmed, String(err));
    assert.match(err.message, /--yes/);
    assert.match(err.message, /calm synth pulse/);
    assert.match(err.message, /15 s/);
    assert.equal(calls, 0);
    assert.equal(existsSync(join(home, "videos", name, "assets/audio/bgm.mp3")), false);

    const r = await cli(["music", "gen", name, "calm synth pulse", "--engine", "elevenlabs"]);
    assert.equal(r.code, 1);
    assert.match(r.err, /--yes/);
    const s = await cli(["sfx", "gen", name, "soft click", "--engine", "elevenlabs", "--seconds", "0.5"]);
    assert.equal(s.code, 1);
    assert.match(s.err, /--yes/);
    assert.equal(existsSync(join(home, "videos", name, "assets/audio")), false);
  } finally {
    if (prev === undefined) delete process.env.ELEVENLABS_API_KEY;
    else process.env.ELEVENLABS_API_KEY = prev;
  }
});

test("sound gen without a key refuses before anything else", slow, async () => {
  const name = await project(12);
  const prev = process.env.ELEVENLABS_API_KEY;
  delete process.env.ELEVENLABS_API_KEY;
  try {
    const r = await cli(["music", "gen", name, "calm", "--engine", "elevenlabs", "--yes"]);
    assert.equal(r.code, 1);
    assert.match(r.err, /ELEVENLABS_API_KEY is not set/);
  } finally {
    if (prev !== undefined) process.env.ELEVENLABS_API_KEY = prev;
  }
});
