import { type Command, UsageError, parse, requirePositional } from "../lib/args.ts";
import { requireVideo } from "../lib/paths.ts";
import { hf } from "../lib/run.ts";

export const previewCommand: Command = {
  summary: "Open the video in the HyperFrames preview (Studio): preview <name> [--port <n>] [--status|--stop]",
  async run(args) {
    const { values, positionals } = parse(args, { port: { type: "string" }, status: { type: "boolean" }, stop: { type: "boolean" } });
    const name = requirePositional(positionals, 0, "video name (preview <name>)");
    const hfArgs = ["preview", requireVideo(name)];
    if (values.port !== undefined) {
      const port = Number(values.port);
      if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new UsageError(`--port must be a whole number 1024–65535, got "${values.port}"`);
      hfArgs.push("--port", String(port));
    }
    if (values.status && values.stop) throw new UsageError("Pass --status or --stop, not both");
    if (values.status) hfArgs.push("--status");
    if (values.stop) hfArgs.push("--stop");
    const r = await hf(hfArgs, { inherit: true });
    return r.code === 0 ? 0 : 1;
  },
};
