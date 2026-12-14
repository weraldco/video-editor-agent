import { existsSync, readFileSync, readdirSync } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import { CaptureError, resolveDevice, runFlow } from "../capture/runner.ts";
import { type Command, UsageError, parse, requirePositional } from "../lib/args.ts";
import { readConfig } from "../lib/config.ts";
import { FlowError, parseFlow } from "../lib/flow.ts";
import { emit } from "../lib/output.ts";
import { requireVideo } from "../lib/paths.ts";

function findFlow(dir: string, arg: string): string {
  for (const candidate of [resolve(arg), join(dir, "flows", arg), join(dir, "flows", `${arg}.yaml`)]) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`flow file ${arg} not found (looked in the current folder and in flows/)`);
}

export const captureCommand: Command = {
  summary: 'Record a web flow: capture web <name> --flow <file> [--dry-run] [--device "iPhone 15"] [--force]',
  async run(args) {
    const { values, positionals, json } = parse(args, {
      flow: { type: "string" },
      "dry-run": { type: "boolean" },
      device: { type: "string" },
      force: { type: "boolean" },
    });
    const platform = requirePositional(positionals, 0, "platform (capture web <name> --flow <file>)");
    if (platform !== "web") {
      throw new UsageError(platform === "ios" || platform === "android" ? `capture ${platform} arrives in phase 2; use capture web` : `Unknown platform "${platform}"; use: capture web <name> --flow <file>`);
    }
    const name = requirePositional(positionals, 1, "video name (capture web <name> --flow <file>)");
    if (typeof values.flow !== "string") throw new UsageError("Missing --flow <file>");
    resolveDevice(values.device as string | undefined); // unknown device → usage error before any work

    const dir = requireVideo(name);
    const flowPath = findFlow(dir, values.flow);
    let flow;
    try {
      flow = parseFlow(readFileSync(flowPath, "utf8"));
    } catch (error) {
      if (error instanceof FlowError) throw new Error(`${basename(flowPath)}: ${error.message}`);
      throw error;
    }
    const cfg = await readConfig(name);
    const flowId = basename(flowPath, extname(flowPath));
    const outDir = join(dir, "assets/ui", flowId);
    const dryRun = values["dry-run"] === true;

    if (!dryRun) {
      const take = join(outDir, "take.mp4");
      if (existsSync(take)) {
        if (!values.force) throw new Error(`assets/ui/${flowId}/take.mp4 exists; pass --force to replace it (the old take is kept as take.prev.mp4)`);
        await rename(take, join(outDir, "take.prev.mp4"));
        for (const f of readdirSync(outDir)) {
          if (/^step-\d+\.png$/.test(f) || f === "events.json") await rm(join(outDir, f));
        }
      }
      await mkdir(outDir, { recursive: true });
    }

    try {
      const result = await runFlow(flow, { baseDir: dir, outDir, dryRun, device: values.device as string | undefined, fps: cfg.fps });
      const tail = result.dryRun ? "Dry run: every step found its element. Nothing was recorded." : `Take: ${result.take}\nEvents: ${result.events}`;
      emit(result, `${result.steps.join("\n")}\n${tail}`, json);
      return 0;
    } catch (error) {
      if (error instanceof CaptureError && !json) console.log(error.steps.slice(0, -1).join("\n"));
      throw error;
    }
  },
};
