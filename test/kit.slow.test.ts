import { test } from "node:test";
import assert from "node:assert/strict";
import { hf } from "../src/lib/run.ts";
import { slow } from "./helpers.ts";
import { kitProject } from "./kit-project.ts";

test("kit demo project passes hyperframes check", slow, async () => {
  const dir = await kitProject("kitdemo");
  const r = await hf(["check", "--json"], { cwd: dir });
  const report = JSON.parse(r.stdout);
  const sections = ["lint", "runtime", "layout", "motion", "contrast", "craft", "audio"];
  const errors = sections.flatMap((s) => (report[s]?.findings ?? report[s]?.issues ?? []).filter((f: { severity: string }) => f.severity === "error").map((f: { code: string; message: string }) => `${s}: ${f.code} ${f.message}`));
  const errorCount = sections.reduce((n, s) => n + (report[s]?.errorCount ?? 0), 0);
  assert.equal(errorCount, 0, errors.join("\n") || JSON.stringify(report).slice(0, 2000));
  assert.equal(report.browserSkipped, false);
});
