import { parseArgs, type ParseArgsOptionsConfig } from "node:util";

/** A bad flag, value or missing argument: the CLI exits 2. */
export class UsageError extends Error {}

export interface Command {
  summary: string;
  run(args: string[]): Promise<number>;
}

export interface Parsed {
  values: Record<string, string | boolean | undefined>;
  positionals: string[];
  json: boolean;
}

/** Strict flag parsing; every command also accepts --json. */
export function parse(args: string[], options: ParseArgsOptionsConfig = {}): Parsed {
  try {
    const { values, positionals } = parseArgs({
      args,
      options: { ...options, json: { type: "boolean" } },
      allowPositionals: true,
      strict: true,
    });
    return { values: values as Parsed["values"], positionals, json: values.json === true };
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[], flag: string): T {
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) return value as T;
  throw new UsageError(`${flag} must be one of: ${allowed.join(", ")}${value === undefined ? "" : ` (got "${value}")`}`);
}

export function requirePositional(positionals: string[], index: number, what: string): string {
  const value = positionals[index];
  if (!value) throw new UsageError(`Missing ${what}`);
  return value;
}
