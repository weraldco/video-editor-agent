const ONES = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const SCALES: Array<[number, string]> = [
  [1_000_000_000, "billion"],
  [1_000_000, "million"],
  [1_000, "thousand"],
];

function underThousand(n: number): string {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} hundred`);
    n %= 100;
  }
  if (n >= 20) {
    parts.push(TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : ""));
  } else if (n > 0 || parts.length === 0) {
    parts.push(ONES[n]);
  }
  return parts.join(" ");
}

function integerToWords(n: number): string {
  if (n === 0) return "zero";
  const parts: string[] = [];
  for (const [size, name] of SCALES) {
    if (n >= size) {
      parts.push(`${underThousand(Math.floor(n / size))} ${name}`);
      n %= size;
    }
  }
  if (n > 0) parts.push(underThousand(n));
  return parts.join(" ");
}

/** English words for 0–999 999 999 (larger works too); decimals read digit by digit: 3.5 → "three point five". */
export function numberToWords(n: number): string {
  if (!Number.isFinite(n)) throw new Error(`not a finite number: ${n}`);
  if (n < 0) return `minus ${numberToWords(-n)}`;
  const [int, frac] = String(n).split(".");
  const head = integerToWords(Number(int));
  return frac ? `${head} point ${[...frac].map((d) => ONES[Number(d)]).join(" ")}` : head;
}

/** Years read as pairs: 1999 → "nineteen ninety nine", 2026 → "twenty twenty six", 2005 → "two thousand five". */
export function yearToWords(y: number): string {
  if (y >= 2000 && y < 2010) return integerToWords(y);
  const hi = Math.floor(y / 100);
  const lo = y % 100;
  if (lo === 0) return `${integerToWords(hi)} hundred`;
  return `${integerToWords(hi)} ${lo < 10 ? `oh ${ONES[lo]}` : integerToWords(lo)}`;
}

const ORDINAL_EXCEPTIONS: Record<string, string> = {
  one: "first", two: "second", three: "third", five: "fifth", eight: "eighth", nine: "ninth", twelve: "twelfth",
};

/** 21 → "twenty first". */
export function ordinalToWords(n: number): string {
  const words = integerToWords(n).split(" ");
  const last = words.pop()!;
  const ord = ORDINAL_EXCEPTIONS[last] ?? (last.endsWith("y") ? `${last.slice(0, -1)}ieth` : `${last}th`);
  return [...words, ord].join(" ");
}
