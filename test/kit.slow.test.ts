import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { repoRoot } from "../src/lib/paths.ts";
import { hf } from "../src/lib/run.ts";
import { slow } from "./helpers.ts";
import { kitProject } from "./kit-project.ts";

test("highlighted caption stays legible over white footage", slow, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const css = ["tokens-clean", "captions"].map(name => readFileSync(join(repoRoot(), `kit/styles/${name}.css`), "utf8")).join("\n");
    await page.setContent(`<style>${css} body { background: white; }</style><span class="dr-caption-line"><span class="dr-caption-word" data-active="true">Launch</span></span>`);
    const colors = await page.evaluate(() => ({
      ink: getComputedStyle(document.querySelector(".dr-caption-word")!).color,
      scrim: getComputedStyle(document.querySelector(".dr-caption-line")!).backgroundColor,
    }));
    const ink = colors.ink.match(/[\d.]+/g)!.map(Number);
    const scrim = colors.scrim.match(/[\d.]+/g)!.map(Number);
    const alpha = scrim[3] ?? 1;
    const background = scrim.slice(0, 3).map(c => c * alpha + 255 * (1 - alpha));
    const luma = (rgb: number[]) => rgb.slice(0, 3).map(c => c / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
    const a = luma(ink), b = luma(background);
    const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    assert.ok(contrast >= 3, `large-text contrast ${contrast.toFixed(2)}:1 over white`);
  } finally {
    await browser.close();
  }
});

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
