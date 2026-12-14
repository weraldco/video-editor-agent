import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { type Command, UsageError, oneOf, parse, requirePositional } from "../lib/args.ts";
import { ASPECTS, KINDS, defaultsFor, resolutionPreset, writeConfig } from "../lib/config.ts";
import { emit } from "../lib/output.ts";
import { assertVideoName, repoRoot, videoDir } from "../lib/paths.ts";
import { hf } from "../lib/run.ts";

const FOLDERS = [
  "flows",
  "script",
  "assets/ui",
  "assets/vo",
  "assets/audio",
  "assets/fonts",
  "assets/brand",
  "compositions",
  "renders",
  "lib",
];

/** Point the starter's CDN GSAP at the local copy: renders must not touch the network. */
export function localizeGsap(html: string): string {
  return html.replace(/<script\s+src="https?:\/\/[^"]*gsap[^"]*"\s*><\/script>/g, '<script src="lib/gsap.min.js"></script>');
}

export const newCommand: Command = {
  summary: "Create a video project: new <name> --kind demo|marketing|launch [--aspect 16:9|9:16|1:1] [--app <url-or-path>]",
  async run(args) {
    const { values, positionals, json } = parse(args, {
      kind: { type: "string" },
      aspect: { type: "string", default: "16:9" },
      app: { type: "string" },
    });
    const name = requirePositional(positionals, 0, "video name (demoreel new <name> --kind demo)");
    try {
      assertVideoName(name);
    } catch (error) {
      throw new UsageError((error as Error).message);
    }
    const kind = oneOf(values.kind, KINDS, "--kind");
    const aspect = oneOf(values.aspect, ASPECTS, "--aspect");

    const dir = videoDir(name);
    if (existsSync(dir)) throw new Error(`videos/${name}/ already exists; pick another name or edit that project`);
    mkdirSync(dirname(dir), { recursive: true });

    try {
      const init = await hf(
        ["init", name, "--non-interactive", "--skip-skills", "--skip-transcribe", "--resolution", resolutionPreset(aspect)],
        { cwd: dirname(dir) },
      );
      if (init.code !== 0 || !existsSync(join(dir, "index.html"))) {
        throw new Error(`hyperframes init failed:\n${(init.stderr || init.stdout).trim()}`);
      }

      for (const folder of FOLDERS) mkdirSync(join(dir, folder), { recursive: true });
      cpSync(join(repoRoot(), "node_modules/gsap/dist/gsap.min.js"), join(dir, "lib/gsap.min.js"));
      const kit = join(repoRoot(), "kit");
      if (existsSync(kit)) cpSync(kit, join(dir, "kit"), { recursive: true });
      else mkdirSync(join(dir, "kit"));

      const indexPath = join(dir, "index.html");
      writeFileSync(indexPath, localizeGsap(readFileSync(indexPath, "utf8")));

      const cfg = defaultsFor(kind, aspect);
      const app = values.app as string | undefined;
      if (app) cfg.app = /^https?:\/\//.test(app) ? { url: app } : { repo: resolve(app) };
      await writeConfig(name, cfg);

      emit(
        { ok: true, name, dir, kind, aspect, fps: cfg.fps, captions: cfg.captions },
        `Created videos/${name}/ (${kind}, ${aspect}, ${cfg.fps} fps). Next: write flows/ and script/, then demoreel capture ${name}.`,
        json,
      );
      return 0;
    } catch (error) {
      rmSync(dir, { recursive: true, force: true }); // we created it above; leave nothing half-made
      throw error;
    }
  },
};
