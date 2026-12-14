import type { Command } from "../lib/args.ts";
import { doctorCommand } from "./doctor.ts";
import { newCommand } from "./new.ts";

/** Every demoreel command, in the order `--help` lists them. */
export const COMMANDS: Record<string, Command> = {
  doctor: doctorCommand,
  new: newCommand,
};
