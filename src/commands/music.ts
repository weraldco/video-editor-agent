import { generateMusic } from "../audio/elevenlabs-sound.ts";
import { importMusic, type MusicResult } from "../audio/music.ts";
import { type Command, UsageError, oneOf, parse, requirePositional } from "../lib/args.ts";
import { emit } from "../lib/output.ts";
import { secondsFlag } from "./sfx.ts";

function summary(r: MusicResult): string {
  const beats = r.beats ? ` · ${r.beats.count} beats${r.beats.bpm ? ` at ${r.beats.bpm} bpm` : ""} → ${r.beats.file}` : "";
  return `music → ${r.path} (${r.duration.toFixed(2)} s, −16 LUFS, 1.5 s fade-out)${beats}\nPaste assets/vo/audio.html's #bgm tag into index.html to duck it under the voice.`;
}

export const musicCommand: Command = {
  summary: 'Music bed: music <name> --file <path> [--seconds] | music gen <name> "<prompt>" --engine elevenlabs [--seconds] [--yes]',
  async run(args) {
    const { values, positionals, json } = parse(args, {
      file: { type: "string" },
      seconds: { type: "string" },
      engine: { type: "string" },
      yes: { type: "boolean" },
    });
    const seconds = secondsFlag(values.seconds, 1, 600);
    if (positionals[0] === "gen") {
      const name = requirePositional(positionals, 1, 'video name (music gen <name> "<prompt>")');
      const prompt = requirePositional(positionals, 2, 'prompt (music gen <name> "<prompt>")').trim();
      if (!prompt) throw new UsageError("The prompt is empty");
      oneOf(values.engine ?? "elevenlabs", ["elevenlabs"] as const, "--engine");
      if (seconds !== undefined && seconds > 120) throw new UsageError("--seconds for generated music must be at most 120");
      const r = await generateMusic(name, prompt, { seconds, yes: values.yes === true });
      emit(r, summary(r), json);
      return 0;
    }
    const name = requirePositional(positionals, 0, "video name (music <name> --file <path>)");
    if (typeof values.file !== "string") throw new UsageError("Missing --file <path> (or use: music gen <name> \"<prompt>\")");
    const r = await importMusic(name, values.file, { seconds });
    emit(r, summary(r), json);
    return 0;
  },
};
