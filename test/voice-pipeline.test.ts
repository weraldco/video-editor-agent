import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { alignWords } from "../src/lib/align.ts";
import { defaultsFor, writeConfig } from "../src/lib/config.ts";
import { run } from "../src/lib/run.ts";
import type { SceneText, VoiceEngine, VoiceOptions } from "../src/voice/engine.ts";
import { PaidCallNotConfirmed, voiceProject } from "../src/voice/pipeline.ts";
import { cli, freshHome } from "./helpers.ts";

class FakeEngine implements VoiceEngine {
  readonly id: "kokoro" | "elevenlabs";
  readonly paid: boolean;
  calls = 0;
  spoken: string[] = [];
  constructor(paid = false) {
    this.paid = paid;
    this.id = paid ? "elevenlabs" : "kokoro";
  }
  cacheKeyParts(o: VoiceOptions): unknown[] {
    return [o.voice, o.speed];
  }
  async synthesize(s: SceneText, outBase: string, _o: VoiceOptions, lex: Map<string, string>) {
    this.calls++;
    this.spoken.push(s.spoken);
    const audioPath = `${outBase}.wav`;
    await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", "1", audioPath]);
    const heard = s.spoken.split(" ").map((text, i) => ({ text, start: i * 0.2, end: i * 0.2 + 0.15 }));
    const { words, confidence } = alignWords(s.written, heard, lex);
    return { audioPath, duration: 1, words, confidence };
  }
}

let home = "";
let name = "";
let n = 0;
const vo = () => join(home, "videos", name, "assets/vo");

async function project(scripts: Record<string, string>): Promise<void> {
  name = `v${++n}`;
  const dir = join(home, "videos", name);
  mkdirSync(join(dir, "script"), { recursive: true });
  writeFileSync(join(dir, "index.html"), `<div id="root" data-composition-id="main" data-start="0" data-duration="10"></div>`);
  await writeConfig(name, defaultsFor("demo", "16:9"));
  for (const [file, text] of Object.entries(scripts)) writeFileSync(join(dir, "script", file), text);
}

const THREE = { "01-a.txt": "Ship it today.", "02-b.txt": "Teams love it.", "03-c.txt": "# payoff\n# silent: 2\n" };

beforeEach(() => {
  home = home || freshHome();
});

test("first run generates every voiced scene and writes artifacts", async () => {
  await project(THREE);
  const fake = new FakeEngine();
  const report = await voiceProject(name, { yes: false, engineOverride: fake });
  assert.deepEqual(report.scenes.map((s) => s.status), ["generated", "generated", "silent"]);
  assert.equal(fake.calls, 2);
  const timeline = JSON.parse(readFileSync(join(vo(), "timeline.json"), "utf8"));
  assert.equal(timeline.total, report.total);
  const captions = JSON.parse(readFileSync(join(vo(), "captions.json"), "utf8"));
  assert.equal(captions.length, report.scenes.reduce((s, x) => s + x.words, 0));
  assert.match(readFileSync(join(vo(), "audio.html"), "utf8"), /id="vo-01-a"[\s\S]*id="bgm"/);
  assert.ok(Array.isArray(JSON.parse(readFileSync(join(vo(), "retime.plan.json"), "utf8"))));
  const meta = JSON.parse(readFileSync(join(vo(), "01-a.json"), "utf8"));
  assert.deepEqual(Object.keys(meta).sort(), ["audio", "duration", "engine", "hash", "words", "written"]);
});

test("second run is fully cached", async () => {
  await project(THREE);
  const fake = new FakeEngine();
  await voiceProject(name, { yes: false, engineOverride: fake });
  const again = await voiceProject(name, { yes: false, engineOverride: fake });
  assert.equal(fake.calls, 2);
  assert.deepEqual(again.scenes.map((s) => s.status), ["cached", "cached", "silent"]);
});

test("--only forces one scene", async () => {
  await project(THREE);
  const fake = new FakeEngine();
  await voiceProject(name, { yes: false, engineOverride: fake });
  const r = await voiceProject(name, { yes: false, engineOverride: fake, only: ["01-a"] });
  assert.deepEqual(r.scenes.map((s) => s.status), ["generated", "cached", "silent"]);
});

test("--only with an unknown scene is an error", async () => {
  await project(THREE);
  await assert.rejects(voiceProject(name, { yes: false, engineOverride: new FakeEngine(), only: ["09-x"] }), /09-x/);
});

test("changing voice invalidates cache", async () => {
  await project(THREE);
  const fake = new FakeEngine();
  await voiceProject(name, { yes: false, engineOverride: fake, voice: "x" });
  const r = await voiceProject(name, { yes: false, engineOverride: fake, voice: "y" });
  assert.equal(fake.calls, 4);
  assert.deepEqual(r.scenes.map((s) => s.status), ["generated", "generated", "silent"]);
});

test("partial take is regenerated", async () => {
  await project(THREE);
  const fake = new FakeEngine();
  await voiceProject(name, { yes: false, engineOverride: fake });
  rmSync(join(vo(), "01-a.json"));
  let r = await voiceProject(name, { yes: false, engineOverride: fake });
  assert.equal(r.scenes[0].status, "generated");
  writeFileSync(join(vo(), "01-a.json"), '{"hash": "ab');
  r = await voiceProject(name, { yes: false, engineOverride: fake });
  assert.equal(r.scenes[0].status, "generated");
  rmSync(join(vo(), "02-b.wav"));
  r = await voiceProject(name, { yes: false, engineOverride: fake });
  assert.equal(r.scenes[1].status, "generated");
});

test("paid engine without --yes refuses and writes nothing", async () => {
  await project(THREE);
  const fake = new FakeEngine(true);
  const err = await voiceProject(name, { yes: false, engineOverride: fake }).catch((e) => e);
  assert.ok(err instanceof PaidCallNotConfirmed, String(err));
  assert.deepEqual(err.scenes, ["01-a", "02-b"]);
  assert.equal(err.chars, "Ship it today.".length + "Teams love it.".length);
  assert.equal(fake.calls, 0);
  assert.deepEqual(existsSync(vo()) ? readdirSync(vo()) : [], []);
});

test("paid engine with everything cached needs no --yes", async () => {
  await project(THREE);
  const fake = new FakeEngine(true);
  const first = await voiceProject(name, { yes: true, engineOverride: fake });
  assert.equal(first.paidChars, "Ship it today.".length + "Teams love it.".length);
  const again = await voiceProject(name, { yes: false, engineOverride: fake });
  assert.equal(again.paidChars, 0);
});

test("lexicon only changes the spoken text", async () => {
  await project({ "01-a.txt": "SaaS teams ship.", "lexicon.yaml": "SaaS: sass\n" });
  const fake = new FakeEngine();
  await voiceProject(name, { yes: false, engineOverride: fake });
  assert.deepEqual(fake.spoken, ["sass teams ship."]);
  const captions = JSON.parse(readFileSync(join(vo(), "captions.json"), "utf8"));
  assert.equal(captions[0].text, "SaaS");
});

test("no scripts is an error", async () => {
  await project({});
  await assert.rejects(voiceProject(name, { yes: false, engineOverride: new FakeEngine() }), /No scene scripts/);
});

test("voice command refuses a paid run without --yes (exit 1, no network)", async () => {
  await project(THREE);
  const prev = process.env.ELEVENLABS_API_KEY;
  delete process.env.ELEVENLABS_API_KEY;
  try {
    const r = await cli(["voice", name, "--engine", "elevenlabs"]);
    assert.equal(r.code, 1);
    assert.match(r.err, /01-a, 02-b/);
    assert.match(r.err, new RegExp(`${"Ship it today.".length + "Teams love it.".length} characters`));
    assert.match(r.err, /re-run with --yes to spend credits/);
  } finally {
    if (prev !== undefined) process.env.ELEVENLABS_API_KEY = prev;
  }
});

test("voice command rejects bad flags with exit 2", async () => {
  await project(THREE);
  assert.equal((await cli(["voice", name, "--speed", "fast"])).code, 2);
  assert.equal((await cli(["voice", name, "--engine", "polly"])).code, 2);
  assert.equal((await cli(["voice"])).code, 2);
  assert.equal((await cli(["voices", "--engine", "polly"])).code, 2);
});
