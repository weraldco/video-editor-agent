import { COMMANDS } from "./commands/index.ts";
import { UsageError } from "./lib/args.ts";
import { loadEnv } from "./lib/env.ts";

export type { Command } from "./lib/args.ts";
/** Every demoreel command. Exit codes: 0 ok, 1 failure, 2 usage error. All accept --json. */
export { COMMANDS };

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
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  if (!command) {
    console.error(`Unknown command: ${name}\n\n${usage()}`);
    return 2;
  }
  try {
    return await command.run(rest);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return error instanceof UsageError ? 2 : 1;
  }
}
