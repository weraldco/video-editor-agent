import YAML from "yaml";
import { numberToWords, ordinalToWords, yearToWords } from "./numbers.ts";

/** `lexicon.yaml`: written word → how to say it. Whole-word, case-sensitive. */
export function parseLexicon(yamlText: string): Map<string, string> {
  const doc = YAML.parse(yamlText) ?? {};
  if (typeof doc !== "object" || Array.isArray(doc)) throw new Error("lexicon must be a mapping of word: pronunciation");
  const lex = new Map<string, string>();
  for (const [written, spoken] of Object.entries(doc)) {
    if (typeof spoken !== "string" || !spoken.trim()) throw new Error(`lexicon entry ${written} must map to a non-empty string`);
    lex.set(written, spoken.trim());
  }
  return lex;
}

/** Lowercase, accents and punctuation removed: the form compared during alignment. */
export function normalizeWord(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]/gu, "");
}

const LEAD = /^[^\p{L}\p{N}$]+/u;
const TRAIL = /[^\p{L}\p{N}%×]+$/u;
const num = (s: string) => Number(s.replace(/,/g, ""));

/** Spoken words for a token's core (punctuation already stripped), or null if it is plain text. */
function expand(core: string): string | null {
  let m: RegExpMatchArray | null;
  if ((m = core.match(/^\$(\d[\d,]*)(?:\.(\d{2}))?$/))) {
    const dollars = num(m[1]);
    const cents = m[2] ? Number(m[2]) : 0;
    const d = `${numberToWords(dollars)} ${dollars === 1 ? "dollar" : "dollars"}`;
    return cents ? `${d} and ${numberToWords(cents)} ${cents === 1 ? "cent" : "cents"}` : d;
  }
  if ((m = core.match(/^(\d[\d,]*(?:\.\d+)?)%$/))) return `${numberToWords(num(m[1]))} percent`;
  if ((m = core.match(/^(\d[\d,]*(?:\.\d+)?)[×x]$/))) return `${numberToWords(num(m[1]))} times`;
  if ((m = core.match(/^(\d+)(st|nd|rd|th)$/i))) return ordinalToWords(Number(m[1]));
  if (/^(1[1-9]\d\d|20\d\d)$/.test(core)) return yearToWords(Number(core));
  if (/^\d[\d,]*(\.\d+)?$/.test(core)) return numberToWords(num(core));
  return null;
}

export interface SpokenToken {
  written: string;
  spoken: string[];
}

/** The text to send to TTS (numbers and lexicon words spelled out, punctuation kept) and, per written token, its spoken words. */
export function speak(written: string, lex: Map<string, string>): { spoken: string; tokens: SpokenToken[] } {
  const out: string[] = [];
  const tokens: SpokenToken[] = [];
  for (const token of written.split(/\s+/).filter(Boolean)) {
    const lead = token.match(LEAD)?.[0] ?? "";
    const rest = token.slice(lead.length);
    const trail = rest.match(TRAIL)?.[0] ?? "";
    const core = rest.slice(0, rest.length - trail.length);
    if (!core) {
      tokens.push({ written: token, spoken: [] });
      out.push(token);
      continue;
    }
    const say = lex.get(core) ?? expand(core);
    if (say !== null) {
      out.push(`${lead}${say}${trail}`);
      tokens.push({ written: token, spoken: say.split(/[\s\-–/]+/).map(normalizeWord).filter(Boolean) });
    } else {
      out.push(token);
      tokens.push({ written: token, spoken: core.split(/[-–/]+/).flatMap((part) => (expand(part) ?? part).split(/\s+/)).map(normalizeWord).filter(Boolean) });
    }
  }
  return { spoken: out.join(" "), tokens };
}
