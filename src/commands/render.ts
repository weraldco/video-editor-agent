import { mkdirSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { type Command, UsageError, oneOf, parse, requirePositional } from "../lib/args.ts";
import { readConfig } from "../lib/config.ts";
import { emit } from "../lib/output.ts";
import { requireVideo } from "../lib/paths.ts";
import { ffprobeJson, hf } from "../lib/run.ts";

/** S3 spike: 4 workers was the fastest setting on this machine, well under the memory ceiling. */
const WORKERS = "4";
const QUALITY = { draft: "draft", final: "delivery" } as const;

const rate = (r: string) => {
  const [n, d] = r.split("/").map(Number);
  return d ? Math.round((n / d) * 1000) / 1000 : n;
};

export const renderCommand: Command = {
  summary: "Render the video to MP4: render <name> [--quality draft|final] [--output <file.mp4>]",
  async run(args) {
    const { values, positionals, json } = parse(args, { quality: { type: "string" }, output: { type: "string" } });
    const name = requirePositional(positionals, 0, "video name (render <name>)");
    const quality = values.quality === undefined ? "final" : oneOf(values.quality, ["draft", "final"] as const, "--quality");
    if (values.output !== undefined && (typeof values.output !== "string" || extname(values.output).toLowerCase() !== ".mp4")) {
      throw new UsageError("--output must be a .mp4 file path");
    }
    const dir = requireVideo(name);
    const cfg = await readConfig(name);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const out = typeof values.output === "string" ? resolve(values.output) : join(dir, "renders", `${name}-${quality}-${stamp}.mp4`);
    mkdirSync(dirname(out), { recursive: true });

    const r = await hf(
      ["render", dir, "--quality", QUALITY[quality], "--fps", String(cfg.fps), "--workers", WORKERS, "--video-frame-format", "png", "--output", out],
      { inherit: !json },
    );
    if (r.code !== 0) throw new Error(`hyperframes render failed (exit ${r.code})${r.stderr ? `: ${r.stderr.trim().split("\n").slice(-3).join(" ")}` : ""}`);

    const info = await ffprobeJson(out);
    const video = (info.streams as Array<Record<string, string | number>>).find((s) => s.codec_type === "video");
    if (!video) throw new Error(`The render at ${out} has no video stream`);
    const report = {
      path: out,
      quality,
      width: Number(video.width),
      height: Number(video.height),
      fps: rate(String(video.avg_frame_rate !== "0/0" ? video.avg_frame_rate : video.r_frame_rate)),
      duration: Math.round(Number(info.format.duration) * 1000) / 1000,
      audio: (info.streams as Array<{ codec_type: string }>).some((s) => s.codec_type === "audio"),
    };
    emit(report, `${out}\n${report.width}×${report.height} · ${report.fps} fps · ${report.duration} s · ${report.audio ? "with audio" : "no audio stream"}`, json);
    return 0;
  },
};
