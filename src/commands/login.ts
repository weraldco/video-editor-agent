import { chmod, mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { type Command, UsageError, parse, requirePositional } from "../lib/args.ts";
import { emit } from "../lib/output.ts";
import { requireVideo } from "../lib/paths.ts";

/**
 * Opens a real browser window for the person to sign in themselves. demoreel never sees
 * what they type; it saves only the browser's storage state, readable by the owner only.
 */
export const loginCommand: Command = {
  summary: "Sign in to your app once for captures: login <name> --url <url> (you type your own password)",
  async run(args) {
    const { values, positionals, json } = parse(args, { url: { type: "string" } });
    const name = requirePositional(positionals, 0, "video name (login <name> --url <url>)");
    const url = values.url;
    if (typeof url !== "string" || !/^https?:\/\//.test(url)) throw new UsageError("Missing --url http(s)://…");

    const authDir = join(requireVideo(name), ".auth");
    const statePath = join(authDir, "state.json");
    await mkdir(authDir, { recursive: true, mode: 0o700 });
    await chmod(authDir, 0o700);

    const browser = await chromium.launch({ headless: false });
    const context = await browser.newContext({ viewport: null });
    const save = async () => {
      const tmp = `${statePath}.tmp`;
      await writeFile(tmp, JSON.stringify(await context.storageState()), { mode: 0o600 });
      await rename(tmp, statePath);
      await chmod(statePath, 0o600);
    };

    const page = await context.newPage();
    await page.goto(url);
    console.error("Sign in in the browser window, then close it. demoreel does not read or log what you type.");

    const timer = setInterval(() => void save().catch(() => {}), 2000);
    await new Promise<void>((done) => {
      const check = () => {
        if (context.pages().length === 0) done();
      };
      context.on("page", (p) => p.on("close", check));
      page.on("close", check);
      browser.on("disconnected", () => done());
    });
    clearInterval(timer);
    await save().catch(() => {}); // the periodic save covers a browser that already exited
    await browser.close().catch(() => {});

    emit({ ok: true, path: statePath }, statePath, json);
    return 0;
  },
};
