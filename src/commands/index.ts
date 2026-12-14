import type { Command } from "../lib/args.ts";
import { captureCommand } from "./capture.ts";
import { checkCommand } from "./check.ts";
import { doctorCommand } from "./doctor.ts";
import { loginCommand } from "./login.ts";
import { musicCommand } from "./music.ts";
import { newCommand } from "./new.ts";
import { previewCommand } from "./preview.ts";
import { renderCommand } from "./render.ts";
import { sfxCommand } from "./sfx.ts";
import { voiceCommand } from "./voice.ts";
import { voicesCommand } from "./voices.ts";
import { zoomplanCommand } from "./zoomplan.ts";

/** Every demoreel command, in the order `--help` lists them. */
export const COMMANDS: Record<string, Command> = {
  doctor: doctorCommand,
  new: newCommand,
  login: loginCommand,
  capture: captureCommand,
  zoomplan: zoomplanCommand,
  voice: voiceCommand,
  voices: voicesCommand,
  sfx: sfxCommand,
  music: musicCommand,
  check: checkCommand,
  preview: previewCommand,
  render: renderCommand,
};
