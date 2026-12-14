import { loadEnv } from "./lib/env.ts";

export interface Command {
  summary: string;
  run(args: string[]): Promise<number>;
}

/** Every demoreel command. Exit codes: 0 ok, 1 failure, 2 usage error. All accept --json. */
export const COMMANDS: Record<string, Command> = {};

function usage(): string {
  const width = Math.max(8, ...Object.keys(COMMANDS).map((n) => n.length));
  const lines = Object.entries(COMMANDS).map(([name, c]) => `  ${name.padEnd(width)}  ${c.summary}`);
  return ["Usage: demoreel <command> [options] [--json]", "", "Commands:", ...lines].join("\n");
}

export async function main(argv: string[]): Promise<number> {
  loadEnv();
  const [name, ...rest] = argv;
  if (!name || name === "--help" || name === "-h" || name === "help") {
    console.log(usage());
    return 0;
  }
  const command = COMMANDS[name];
  if (!command) {
    console.error(`Unknown command: ${name}\n\n${usage()}`);
    return 2;
  }
  try {
    return await command.run(rest);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}
