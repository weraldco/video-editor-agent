import YAML from "yaml";

/** How a step finds an element. A bare string is visible text, unless it starts like a CSS selector (#, ., [). */
export type Locator =
  | string
  | { role: string; name?: string }
  | { label: string }
  | { text: string }
  | { css: string }
  | { testId: string };

export type LocatorObject = Exclude<Locator, string>;

export type Step =
  | { goto: string }
  | { hold: number }
  | { mark: string }
  | { click: Locator }
  | { type: LocatorObject & { text: string; cps?: number } }
  | { press: string }
  | { waitFor: Locator }
  | { scroll: { to: Locator; duration?: number } }
  | { hover: Locator };

export interface Flow {
  app: string;
  viewport: { width: number; height: number; scale: number };
  auth?: string;
  clean: string[];
  holdAfter: number;
  steps: Step[];
}

export class FlowError extends Error {}

export const DEFAULT_VIEWPORT = { width: 1440, height: 900, scale: 2 };
export const DEFAULT_CPS = 14;
export const DEFAULT_SCROLL_DURATION = 0.8;
const LOCATOR_KEYS = ["role", "label", "text", "css", "testId"] as const;
const FLOW_KEYS = new Set(["app", "viewport", "auth", "clean", "holdAfter", "steps"]);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const isPositive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

export function toLocatorObject(loc: Locator): LocatorObject {
  if (typeof loc !== "string") return loc;
  return /^[#.[]/.test(loc) ? { css: loc } : { text: loc };
}

/** Validate a locator; `extra` lists keys allowed beside it (type's text/cps). Returns a problem or null. */
function locatorProblem(value: unknown, extra: string[] = []): string | null {
  if (isText(value)) return extra.length ? "needs an object with a locator and text" : null;
  if (!isObj(value)) return "needs a locator: text, or { role | label | text | css | testId }";
  const kinds = LOCATOR_KEYS.filter((k) => k in value && !extra.includes(k)); // type's `text` is what to type
  const options = LOCATOR_KEYS.filter((k) => !extra.includes(k)).join(", ");
  if (kinds.length !== 1) return `needs exactly one of ${options} (got ${kinds.join(", ") || "none"})`;
  const kind = kinds[0];
  if (!isText(value[kind])) return `${kind} must be a non-empty string`;
  const allowed = new Set<string>([kind, ...extra, ...(kind === "role" ? ["name"] : [])]);
  const unknown = Object.keys(value).filter((k) => !allowed.has(k));
  if (unknown.length) return `unknown field ${unknown.join(", ")}`;
  if (kind === "role" && "name" in value && typeof value.name !== "string") return "name must be a string";
  return null;
}

function parseStep(raw: unknown, n: number): Step {
  if (!isObj(raw)) throw new FlowError(`step ${n}: must be a mapping like { click: "Save" }`);
  const keys = Object.keys(raw);
  const label = `step ${n} (${keys.join(", ")})`;
  if (keys.length !== 1) throw new FlowError(`${label}: one action per step`);
  const key = keys[0];
  const value = raw[key];
  const fail = (problem: string): never => {
    throw new FlowError(`${label}: ${problem}`);
  };

  switch (key) {
    case "goto":
    case "mark":
    case "press":
      if (!isText(value)) fail("must be a non-empty string");
      return { [key]: value } as Step;
    case "hold":
      if (!isPositive(value)) fail("must be a positive number of seconds");
      return { hold: value as number };
    case "click":
    case "waitFor":
    case "hover": {
      const problem = locatorProblem(value);
      if (problem) fail(problem);
      return { [key]: value } as Step;
    }
    case "type": {
      if (!isObj(value) || !isText(value.text)) fail("needs text to type");
      const v = value as Obj;
      const problem = locatorProblem(v, ["text", "cps"]);
      if (problem) fail(problem);
      if ("cps" in v && !isPositive(v.cps)) fail("cps must be a positive number");
      return { type: { ...v, cps: (v.cps as number | undefined) ?? DEFAULT_CPS } as LocatorObject & { text: string; cps: number } };
    }
    case "scroll": {
      if (!isObj(value)) fail("needs { to: <locator>, duration? }");
      const v = value as Obj;
      const problem = locatorProblem(v.to);
      if (problem) fail(`to ${problem}`);
      if ("duration" in v && !isPositive(v.duration)) fail("duration must be a positive number");
      const unknown = Object.keys(v).filter((k) => k !== "to" && k !== "duration");
      if (unknown.length) fail(`unknown field ${unknown.join(", ")}`);
      return { scroll: { to: v.to as Locator, duration: (v.duration as number | undefined) ?? DEFAULT_SCROLL_DURATION } };
    }
    default:
      return fail("unknown action; use goto, hold, mark, click, type, press, waitFor, scroll or hover");
  }
}

export function parseFlow(yamlText: string): Flow {
  let doc: unknown;
  try {
    doc = YAML.parse(yamlText);
  } catch (error) {
    throw new FlowError(`invalid YAML: ${(error as Error).message.split("\n")[0]}`);
  }
  if (!isObj(doc)) throw new FlowError("flow must be a mapping with app and steps");
  const unknown = Object.keys(doc).filter((k) => !FLOW_KEYS.has(k));
  if (unknown.length) throw new FlowError(`unknown field ${unknown.join(", ")}`);
  if (!isText(doc.app)) throw new FlowError("app is required: the URL to open, e.g. http://localhost:3000");

  const vp = doc.viewport ?? {};
  if (!isObj(vp)) throw new FlowError("viewport must be { width, height, scale }");
  const viewport = { ...DEFAULT_VIEWPORT, ...vp };
  for (const k of ["width", "height", "scale"] as const) {
    if (!isPositive(viewport[k])) throw new FlowError(`viewport.${k} must be a positive number`);
  }

  if (doc.auth !== undefined && !isText(doc.auth)) throw new FlowError("auth must be a path string");
  const clean = doc.clean ?? [];
  if (!Array.isArray(clean) || !clean.every(isText)) throw new FlowError("clean must be a list of CSS selectors");
  const holdAfter = doc.holdAfter ?? 0.8;
  if (typeof holdAfter !== "number" || holdAfter < 0) throw new FlowError("holdAfter must be a number of seconds >= 0");
  if (!Array.isArray(doc.steps)) throw new FlowError("steps must be a list");

  return {
    app: doc.app,
    viewport: viewport as Flow["viewport"],
    ...(doc.auth !== undefined ? { auth: doc.auth as string } : {}),
    clean: clean as string[],
    holdAfter,
    steps: doc.steps.map((s, i) => parseStep(s, i + 1)),
  };
}
