import { relative } from "node:path";
import { generateSoundEffect } from "../audio/elevenlabs-sound.ts";
import { generateSfx } from "../audio/sfx.ts";
import { type Command, UsageError, oneOf, parse, requirePositional } from "../lib/args.ts";
import { emit } from "../lib/output.ts";
import { libraryDir } from "../lib/paths.ts";

export function secondsFlag(raw: unknown, min: number, max: number): number | undefined {
  if (raw === undefined) return undefined;
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds < min || seconds > max) throw new UsageError(`--seconds must be a number from ${min} to ${max}, got "${raw}"`);
  return seconds;
}

export const sfxCommand: Command = {
  summary: 'UI sounds: sfx [--regen] (library/sfx/) | sfx gen <name> "<prompt>" --engine elevenlabs [--seconds] [--name] [--yes]',
  async run(args) {
    const { values, positionals, json } = parse(args, {
      regen: { type: "boolean" },
      engine: { type: "string" },
      seconds: { type: "string" },
      name: { type: "string" },
      yes: { type: "boolean" },
    });
    if (positionals.length === 0) {
      const files = await generateSfx(libraryDir("sfx"), values.regen === true);
      emit({ files }, `${files.length} sounds in ${relative(process.cwd(), libraryDir("sfx")) || "."}/`, json);
      return 0;
    }
    if (positionals[0] !== "gen") throw new UsageError(`Unknown sfx action "${positionals[0]}"; use: sfx [--regen] | sfx gen <name> "<prompt>"`);
    const name = requirePositional(positionals, 1, 'video name (sfx gen <name> "<prompt>")');
    const prompt = requirePositional(positionals, 2, 'prompt (sfx gen <name> "<prompt>")').trim();
    if (!prompt) throw new UsageError("The prompt is empty");
    oneOf(values.engine ?? "elevenlabs", ["elevenlabs"] as const, "--engine");
    const r = await generateSoundEffect(name, prompt, {
      seconds: secondsFlag(values.seconds, 0.5, 30),
      fileName: values.name as string | undefined,
      yes: values.yes === true,
    });
    emit(r, `sfx → ${r.path}`, json);
    return 0;
  },
};
