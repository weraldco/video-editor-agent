// Script-to-ASR word alignment: the written script is the truth for spelling, the recognizer
// is the truth for timing. Both sides are reduced to normalized spoken words, matched with a
// longest-common-subsequence pass (fuzzy for near misses), then mapped back to written tokens.
import { speak } from "./lexicon.ts";
import type { TimedWord } from "./types.ts";

interface Spoken {
  w: string;
  start: number;
  end: number;
}

const SECONDS_PER_CHAR = 0.065; // fallback pace when there is no timing to interpolate from

function levenshtein(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

function same(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4) return false;
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length) >= 0.75;
}

/** Recognized words → normalized spoken words, splitting a word's time evenly across its parts. */
function spokenRecognized(recognized: TimedWord[], lex: Map<string, string>): Spoken[] {
  const out: Spoken[] = [];
  for (const r of recognized) {
    const parts = speak(r.text, lex).tokens.flatMap((t) => t.spoken);
    const step = parts.length ? (r.end - r.start) / parts.length : 0;
    parts.forEach((w, i) => out.push({ w, start: r.start + i * step, end: r.start + (i + 1) * step }));
  }
  return out;
}

/** Index pairs (target i, recognized j) of a longest common subsequence under `same`. */
function lcs(a: string[], b: string[]): Array<[number, number]> {
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = same(a[i], b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const pairs: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (same(a[i], b[j]) && dp[i][j] === dp[i + 1][j + 1] + 1) {
      pairs.push([i, j]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return pairs;
}

const round = (s: number) => Math.round(s * 1000) / 1000;

export function alignWords(written: string, recognized: TimedWord[], lex: Map<string, string> = new Map()): { words: TimedWord[]; confidence: number } {
  const { tokens } = speak(written, lex);

  // Merge punctuation-only tokens into the previous word (or the next one at the start).
  const units: Array<{ text: string; spoken: string[] }> = [];
  let pending = "";
  for (const t of tokens) {
    if (!t.spoken.length) {
      if (units.length) units[units.length - 1].text += ` ${t.written}`;
      else pending += `${t.written} `;
      continue;
    }
    units.push({ text: pending + t.written, spoken: t.spoken });
    pending = "";
  }
  if (pending && units.length) units[units.length - 1].text += ` ${pending.trim()}`;

  const target: Array<{ w: string; unit: number }> = units.flatMap((u, k) => u.spoken.map((w) => ({ w, unit: k })));
  const heard = spokenRecognized(recognized, lex);
  const pairs = lcs(target.map((t) => t.w), heard.map((h) => h.w));

  const times: Array<{ start: number; end: number } | null> = units.map(() => null);
  for (const [ti, hj] of pairs) {
    const k = target[ti].unit;
    const h = heard[hj];
    const cur = times[k];
    times[k] = cur ? { start: Math.min(cur.start, h.start), end: Math.max(cur.end, h.end) } : { start: h.start, end: h.end };
  }

  // Interpolate runs of unmatched units between their matched neighbours, by character length.
  const chars = (k: number) => Math.max(1, units[k].spoken.join("").length);
  let k = 0;
  while (k < units.length) {
    if (times[k]) {
      k++;
      continue;
    }
    let e = k;
    while (e < units.length && !times[e]) e++;
    const run = Array.from({ length: e - k }, (_, i) => k + i);
    const total = run.reduce((s, i) => s + chars(i), 0);
    const prevEnd = k > 0 ? times[k - 1]!.end : undefined;
    const nextStart = e < units.length ? times[e]!.start : undefined;
    const from = prevEnd ?? (nextStart !== undefined ? Math.max(0, nextStart - total * SECONDS_PER_CHAR) : heard[0]?.start ?? 0);
    const to = nextStart ?? (prevEnd !== undefined ? prevEnd + total * SECONDS_PER_CHAR : from + total * SECONDS_PER_CHAR);
    const span = Math.max(0, to - from);
    let at = from;
    for (const i of run) {
      const d = (span * chars(i)) / total;
      times[i] = { start: at, end: at + d };
      at += d;
    }
    k = e;
  }

  let lastStart = 0;
  const words: TimedWord[] = units.map((u, i) => {
    const start = Math.max(times[i]!.start, lastStart);
    lastStart = start;
    return { id: `w${i}`, text: u.text, start: round(start), end: round(Math.max(times[i]!.end, start)) };
  });
  return { words, confidence: target.length ? round(pairs.length / target.length) : 1 };
}
