import { createInterface } from "node:readline/promises";
import { type Command, parse } from "../lib/args.ts";
import { emit } from "../lib/output.ts";
import { CHECKS, type DoctorRow, evaluate, probeAll } from "../lib/probes.ts";
import { hyperframesBin, run } from "../lib/run.ts";

function table(rows: DoctorRow[]): string {
  const width = Math.max(...rows.map((r) => r.id.length));
  return rows
    .map((r) => {
      const mark = r.ok ? "✓" : r.required ? "✗" : "·";
      const info = [r.version, r.detail].filter(Boolean).join("  ");
      return `${mark} ${r.id.padEnd(width)}  ${r.required ? "required" : "optional"}  ${info}`.trimEnd();
    })
    .join("\n");
}

async function confirm(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^y(es)?$/i.test((await rl.question(`${question} [y/N] `)).trim());
  } finally {
    rl.close();
  }
}

export const doctorCommand: Command = {
  summary: "Check the toolchain: doctor [--fix] [--yes]",
  async run(args) {
    const { values, json } = parse(args, { fix: { type: "boolean" }, yes: { type: "boolean" } });
    let report = evaluate(await probeAll());

    if (values.fix) {
      const failing = CHECKS.filter((c) => c.required && c.fix && !report.rows.find((r) => r.id === c.id)?.ok);
      for (const check of failing) {
        const fix = check.fix!;
        if (!values.yes && !(await confirm(`Install ${fix.describe}?`))) {
          console.error(`Skipped ${check.id}${process.stdin.isTTY ? "" : " (no terminal; pass --yes to accept)"}`);
          continue;
        }
        for (const step of fix.steps) {
          const cmd = step.cmd === "hyperframes" ? hyperframesBin() : step.cmd;
          const r = await run(cmd, step.args, { env: step.env, inherit: true }).catch(() => ({ code: 127 }));
          if (r.code !== 0) {
            console.error(`${check.id}: "${step.cmd} ${step.args.join(" ")}" failed (exit ${r.code})`);
            break;
          }
        }
      }
      if (failing.length) report = evaluate(await probeAll());
    }

    const human = `${table(report.rows)}\n\n${report.ok ? "Ready." : "Missing required tools. Run: demoreel doctor --fix"}`;
    emit(report, human, json);
    return report.ok ? 0 : 1;
  },
};
