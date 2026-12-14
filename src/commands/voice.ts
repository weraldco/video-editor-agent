import { type Command, UsageError, oneOf, parse, requirePositional } from "../lib/args.ts";
import { VOICE_ENGINES } from "../lib/config.ts";
import { emit } from "../lib/output.ts";
import { voiceProject, type VoiceReport } from "../voice/pipeline.ts";

function speedFlag(raw: unknown): number | undefined {
  if (raw === undefined) return undefined;
  const speed = Number(raw);
  if (!Number.isFinite(speed) || speed < 0.5 || speed > 2) throw new UsageError(`--speed must be a number from 0.5 to 2, got "${raw}"`);
  return speed;
}

function table(r: VoiceReport): string {
  const rows = r.scenes.map((s) => {
    const voice = s.status === "silent" ? "voice —          " : `voice ${s.start.toFixed(2)}–${s.end.toFixed(2)}`;
    return `${s.id.padEnd(16)} ${voice}  ${String(s.words).padStart(3)} words  ${s.status}`;
  });
  rows.push(`total ${r.total.toFixed(2)} s (root data-duration) · speech ends ${r.speechEnd.toFixed(2)} s`);
  rows.push(`→ assets/vo/timeline.json, captions.json, audio.html, retime.plan.json (${r.edits} edits)`);
  if (r.engine === "elevenlabs") rows.push(`paid characters: ${r.paidChars}`);
  for (const w of r.warnings) rows.push(`⚠ ${w}`);
  return rows.join("\n");
}

export const voiceCommand: Command = {
  summary: "Voice the scene scripts: voice <name> [--engine kokoro|elevenlabs] [--voice] [--model] [--speed] [--only a,b] [--yes]",
  async run(args) {
    const { values, positionals, json } = parse(args, {
      engine: { type: "string" },
      voice: { type: "string" },
      model: { type: "string" },
      speed: { type: "string" },
      only: { type: "string" },
      yes: { type: "boolean" },
    });
    const name = requirePositional(positionals, 0, "video name (voice <name>)");
    const engine = values.engine === undefined ? undefined : oneOf(values.engine, VOICE_ENGINES, "--engine");
    const speed = speedFlag(values.speed);
    const only = typeof values.only === "string" ? values.only.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
    const report = await voiceProject(name, {
      engine,
      voice: values.voice as string | undefined,
      model: values.model as string | undefined,
      speed,
      only,
      yes: values.yes === true,
    });
    emit(report, table(report), json);
    return 0;
  },
};
