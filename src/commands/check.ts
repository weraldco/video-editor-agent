import { existsSync, readdirSync } from "node:fs";
import { appendFile, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { captionOverlaps, durationMismatch, type Finding, freezeStretches, loudnessIssues, pendingEdits, remoteAssets, unreadableShots } from "../check/checks.ts";
import { type Command, UsageError, parse, requirePositional } from "../lib/args.ts";
import { dimsFor, readConfig } from "../lib/config.ts";
import { emit } from "../lib/output.ts";
import { requireVideo } from "../lib/paths.ts";
import { ffprobeJson, hf } from "../lib/run.ts";
import type { Timeline } from "../lib/timeline.ts";
import type { Box, EventLog } from "../lib/types.ts";
import type { CameraKey } from "../lib/zoomplan.ts";

const HF_SECTIONS = ["lint", "runtime", "layout", "motion", "contrast", "craft", "audio", "hdr"];

/** Where the kit's captions sit (kit/styles/captions.css): one line, centred, above the bottom margin. */
export function captionBand(frame: { w: number; h: number }): Box {
  const portrait = frame.h > frame.w;
  const bottom = portrait ? 680 : 96;
  const width = Math.min(frame.w, portrait ? 900 : 1600);
  const height = 100;
  return { x: (frame.w - width) / 2, y: frame.h - bottom - height, w: width, h: height };
}

interface HfFinding {
  severity?: string;
  code?: string;
  message?: string;
  time?: number;
  sourceFile?: string;
}

async function hyperframesFindings(dir: string): Promise<Finding[]> {
  const r = await hf(["check", "--json"], { cwd: dir });
  let report: Record<string, { findings?: HfFinding[]; issues?: HfFinding[] } | undefined>;
  try {
    report = JSON.parse(r.stdout);
  } catch {
    const why = (r.stderr || r.stdout).trim().split("\n").slice(-3).join(" ");
    return [{ level: "error", check: "hyperframes", message: `hyperframes check gave no report (exit ${r.code}): ${why}` }];
  }
  const findings: Finding[] = [];
  for (const section of HF_SECTIONS) {
    for (const f of report[section]?.findings ?? report[section]?.issues ?? []) {
      if (f.severity !== "error" && f.severity !== "warning") continue;
      findings.push({
        level: f.severity === "error" ? "error" : "warn",
        check: `hyperframes/${section}${f.code ? `/${f.code}` : ""}`,
        message: `${f.sourceFile ? `${f.sourceFile}: ` : ""}${f.message ?? "(no message)"}`,
        ...(typeof f.time === "number" ? { at: f.time } : {}),
      });
    }
  }
  return findings;
}

function compositionFiles(dir: string): string[] {
  const files = ["index.html"];
  const comps = join(dir, "compositions");
  if (existsSync(comps)) for (const f of readdirSync(comps).sort()) if (f.endsWith(".html")) files.push(`compositions/${f}`);
  return files.filter((f) => existsSync(join(dir, f)));
}

async function renderFindings(file: string): Promise<Finding[]> {
  const findings = await freezeStretches(file);
  const info = await ffprobeJson(file);
  const hasAudio = (info.streams as Array<{ codec_type: string }>).some((s) => s.codec_type === "audio");
  if (!hasAudio) return [...findings, { level: "warn", check: "audio", message: "the render has no audio stream (no voice or music)" }];
  const r = await hf(["audio", file, "--only", "loudness", "--json"]);
  const loudness = r.code === 0 ? JSON.parse(r.stdout).items?.[0]?.loudness : undefined;
  if (!loudness) return [...findings, { level: "warn", check: "loudness", message: `could not measure loudness: ${r.stderr.trim().split("\n").pop() ?? `exit ${r.code}`}` }];
  return [...findings, ...loudnessIssues({ lufs: loudness.lufsIntegrated, truePeak: loudness.truePeakDb })];
}

/** Every check whose inputs exist in the project (and the render's, when one is given). */
export async function runChecks(name: string, render?: string): Promise<Finding[]> {
  const dir = requireVideo(name);
  const findings = await hyperframesFindings(dir);
  const root = await readFile(join(dir, "index.html"), "utf8");

  const timelineFile = join(dir, "assets/vo/timeline.json");
  if (existsSync(timelineFile)) {
    const timeline = JSON.parse(await readFile(timelineFile, "utf8")) as Timeline;
    findings.push(...durationMismatch(root, timeline), ...pendingEdits(root, timeline));
  }

  for (const file of compositionFiles(dir)) {
    const html = file === "index.html" ? root : await readFile(join(dir, file), "utf8");
    findings.push(...remoteAssets(html).map((f) => ({ ...f, message: `${file}: ${f.message}` })));
  }

  const ui = join(dir, "assets/ui");
  if (existsSync(ui)) {
    const frame = dimsFor((await readConfig(name)).aspect);
    for (const flow of readdirSync(ui).sort()) {
      const planFile = join(ui, flow, "zoomplan.json");
      if (!existsSync(planFile)) continue;
      const plan = JSON.parse(await readFile(planFile, "utf8")) as { camera: CameraKey[]; stage: { scale: number }; viewport: { w: number; h: number } };
      const tag = (f: Finding): Finding => ({ ...f, message: `${flow} (take time): ${f.message}` });
      findings.push(...unreadableShots(plan.camera).map(tag));
      const eventsFile = join(ui, flow, "events.json");
      if (existsSync(eventsFile)) {
        const log = JSON.parse(await readFile(eventsFile, "utf8")) as EventLog;
        const stage = { w: plan.viewport.w * plan.stage.scale, h: plan.viewport.h * plan.stage.scale, scale: plan.stage.scale };
        findings.push(...captionOverlaps(plan.camera, log.events, captionBand(frame), frame, stage, plan.viewport).map(tag));
      }
    }
  }

  if (render) findings.push(...(await renderFindings(render)));
  return findings;
}

const line = (f: Finding) => `${f.level === "error" ? "✖" : "⚠"} ${f.check}: ${f.message}${f.at !== undefined ? ` (at ${f.at} s)` : ""}`;

export const checkCommand: Command = {
  summary: "Check a video before rendering; findings go to REVIEW.md: check <name> [--render <file>]",
  async run(args) {
    const { values, positionals, json } = parse(args, { render: { type: "string" } });
    const name = requirePositional(positionals, 0, "video name (check <name> [--render <file>])");
    const dir = requireVideo(name);
    let render: string | undefined;
    if (values.render !== undefined) {
      if (typeof values.render !== "string" || !values.render) throw new UsageError("--render needs a file path");
      render = resolve(values.render);
      if (!existsSync(render)) throw new Error(`No render at ${render}`);
    }

    const findings = await runChecks(name, render);
    const errors = findings.filter((f) => f.level === "error").length;
    const warnings = findings.length - errors;
    const summary = `${errors} error(s), ${warnings} warning(s)${render ? "" : " (render checks skipped: pass --render <file>)"}`;
    const entry = [`\n## demoreel check ${new Date().toISOString()}\n`, ...(findings.length ? findings.map((f) => `- ${line(f)}`) : ["- no findings"]), `\n${summary}\n`].join("\n");
    await appendFile(join(dir, "REVIEW.md"), entry);

    emit({ ok: errors === 0, errors, warnings, findings, review: join(dir, "REVIEW.md") }, [...findings.map(line), summary, "→ REVIEW.md"].join("\n"), json);
    return errors ? 1 : 0;
  },
};
