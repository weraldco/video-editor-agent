import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { type Command, UsageError, parse, requirePositional } from "../lib/args.ts";
import { writeAtomic } from "../lib/atomic.ts";
import { dimsFor, readConfig } from "../lib/config.ts";
import { emit } from "../lib/output.ts";
import { requireVideo } from "../lib/paths.ts";
import type { EventLog } from "../lib/types.ts";
import { defaultCameraOpts, planCamera, planCursor, stageScale } from "../lib/zoomplan.ts";

export const zoomplanCommand: Command = {
  summary: "Plan camera moves and the cursor from a capture: zoomplan <name> --flow <flow-id>",
  async run(args) {
    const { values, positionals, json } = parse(args, { flow: { type: "string" } });
    const name = requirePositional(positionals, 0, "video name (zoomplan <name> --flow <flow-id>)");
    const flowId = values.flow;
    if (typeof flowId !== "string") throw new UsageError("Missing --flow <flow-id> (the folder name under assets/ui/)");
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(flowId) || flowId.includes("..")) throw new UsageError(`--flow must be a flow id such as "signup", got "${flowId}"`);

    const dir = requireVideo(name);
    const take = join(dir, "assets/ui", flowId);
    const eventsFile = join(take, "events.json");
    if (!existsSync(eventsFile)) throw new Error(`No assets/ui/${flowId}/events.json; record it first with: demoreel capture web ${name} --flow ${flowId}`);
    const log = JSON.parse(await readFile(eventsFile, "utf8")) as EventLog;
    const cfg = await readConfig(name);
    const o = defaultCameraOpts(dimsFor(cfg.aspect));

    const plan = {
      camera: planCamera(log, o),
      cursor: planCursor(log),
      stage: { pad: o.stagePad, scale: Math.round(stageScale(log, o) * 1e6) / 1e6 },
      viewport: log.viewport,
    };
    const out = join(take, "zoomplan.json");
    await writeAtomic(out, JSON.stringify(plan, null, 2) + "\n");
    const shots = plan.camera.filter((k) => k.zoom > 1).length;
    const unreadable = plan.camera.filter((k) => k.zoom > 1 && !k.readable).length;
    emit(plan, `${shots} camera shot(s), ${plan.cursor.length} cursor keys → assets/ui/${flowId}/zoomplan.json${unreadable ? `\n⚠ ${unreadable} shot(s) cannot zoom far enough for small text to read` : ""}`, json);
    return 0;
  },
};
