import type { DateFormat } from "./types";

const MONTH_NAMES = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

function monthNumber(name: string): number | null {
  const n = name.toLowerCase().replace(/\.$/, "");
  if (n === "sept") return 9;
  if (n.length < 3) return null;
  const i = MONTH_NAMES.findIndex((m) => m.startsWith(n));
  return i === -1 ? null : i + 1;
}

function toIso(y: number, m: number, d: number): string | null {
  if (y < 100) y += y < 70 ? 2000 : 1900;
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1) return null;
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (d > daysInMonth) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Strip weekday prefixes and trailing times: "Mon, 03/04/2026 14:22:01" -> "03/04/2026". */
function cleanDate(raw: string): string {
  return raw
    .trim()
    .replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/i, "")
    .replace(/(T|\s+)\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?\s*(am|pm)?\s*(Z|[+-]\d{2}:?\d{2})?$/i, "")
    .trim();
}

const NUMERIC_DATE = /^(\d{1,4})[/\-.](\d{1,2})[/\-.](\d{2,4})$/;
const COMPACT_DATE = /^(\d{4})(\d{2})(\d{2})$/;
const DAY_MONTHNAME = /^(\d{1,2})(?:st|nd|rd|th)?[\s\-/.]*([a-z]{3,9})\.?[\s\-/.,]*(\d{2,4})$/i;
const MONTHNAME_DAY = /^([a-z]{3,9})\.?[\s\-/.]*(\d{1,2})(?:st|nd|rd|th)?,?[\s\-/.]*(\d{2,4})$/i;

/** Parse a date string into ISO yyyy-mm-dd, or null if it isn't one. */
export function parseDate(raw: string, format: DateFormat): string | null {
  const s = cleanDate(raw);
  if (!s) return null;

  let m = s.match(COMPACT_DATE);
  if (m) return toIso(+m[1], +m[2], +m[3]);

  m = s.match(NUMERIC_DATE);
  if (m) {
    const [, a, b, c] = m;
    if (a.length === 4) return toIso(+a, +b, +c);
    if (c.length === 3 || a.length === 3) return null;
    return format === "DMY" ? toIso(+c, +b, +a) : toIso(+c, +a, +b);
  }

  m = s.match(DAY_MONTHNAME);
  if (m) {
    const month = monthNumber(m[2]);
    return month ? toIso(+m[3], month, +m[1]) : null;
  }

  m = s.match(MONTHNAME_DAY);
  if (m) {
    const month = monthNumber(m[1]);
    return month ? toIso(+m[3], month, +m[2]) : null;
  }

  return null;
}

/** How well the dates are ordered (statements are sorted, ascending or descending). */
function orderScore(values: string[], format: DateFormat): number {
  const dates = values.map((v) => parseDate(v, format)).filter((d): d is string => d !== null);
  let up = 0;
  let down = 0;
  for (let i = 1; i < dates.length; i++) {
    if (dates[i] >= dates[i - 1]) up++;
    if (dates[i] <= dates[i - 1]) down++;
  }
  return Math.max(up, down) + dates.length; // unparseable dates count against a format
}

/**
 * Work out whether 03/04/2026 means March 4 or April 3 by looking at the whole column.
 * Any day > 12 proves it; otherwise fall back to whichever reading keeps the statement sorted.
 */
export function detectDateFormat(values: string[]): { format: DateFormat; confident: boolean } {
  let dmyEvidence = false;
  let mdyEvidence = false;
  let numeric = 0;
  for (const v of values) {
    const m = cleanDate(v).match(NUMERIC_DATE);
    if (!m || m[1].length === 4) continue;
    numeric++;
    const a = +m[1];
    const b = +m[2];
    if (a > 12 && b <= 12) dmyEvidence = true;
    if (b > 12 && a <= 12) mdyEvidence = true;
  }
  if (numeric === 0) return { format: "MDY", confident: true };
  if (dmyEvidence !== mdyEvidence) return { format: dmyEvidence ? "DMY" : "MDY", confident: true };

  const dmy = orderScore(values, "DMY");
  const mdy = orderScore(values, "MDY");
  return { format: dmy > mdy ? "DMY" : "MDY", confident: false };
}

/** True when the column uses a comma as the decimal separator (1.234,56). */
export function detectDecimalComma(values: string[]): boolean {
  let comma = 0;
  let dot = 0;
  for (const v of values) {
    const s = v.replace(/[^\d.,]/g, "");
    if (/,\d{1,2}$/.test(s)) comma++;
    else if (/\.\d{1,2}$/.test(s)) dot++;
  }
  return comma > dot;
}

/**
 * Parse a money string into a number. Handles currency symbols and codes, thousands separators,
 * (45.00), 45.00-, -$45, 45.00 DR / CR, and decimal commas.
 */
export function parseAmount(raw: string, decimalComma = false): number | null {
  let s = raw.trim();
  if (!s) return null;

  let negative = false;
  const suffix = s.match(/\s*(dr|cr|debit|credit)\.?$/i);
  if (suffix) {
    negative = /^d/i.test(suffix[1]);
    s = s.slice(0, suffix.index).trim();
  }
  if (s.includes("(") && s.includes(")")) negative = true;
  if (/[-−]/.test(s)) negative = true;

  s = s.replace(/[^\d.,]/g, "");
  if (!/\d/.test(s)) return null;
  s = decimalComma ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;

  const n = parseFloat(s);
  if (Number.isNaN(n)) return null;
  return negative ? -n : n;
}

const DEBIT_WORDS = new Set(["dr", "d", "debit", "db", "withdrawal", "out", "-"]);
const CREDIT_WORDS = new Set(["cr", "c", "credit", "deposit", "in", "+"]);

/** Interpret a DR/CR style indicator. Returns -1 for money out, 1 for money in, null if unknown. */
export function parseDirection(raw: string): -1 | 1 | null {
  const s = raw.trim().toLowerCase().replace(/\.$/, "");
  if (DEBIT_WORDS.has(s)) return -1;
  if (CREDIT_WORDS.has(s)) return 1;
  return null;
}

/** Payment processors that print their own name before the "*" and the real store after it (SQ = Square, TST = Toast, SP = Shopify). */
const PROCESSOR_PREFIX = /(^|\s)(SQ|SQUARE|PAYPAL|PP|TST|TOAST|SP|SUMUP|ZETTLE_?)$/i;

/** Google prints the product after the "*", often followed by a support link: "GOOGLE *YouTube g.co/helppay# CA". */
const GOOGLE_PREFIX = /(?:^|\s)(GOOGLE)$/i;
const GOOGLE_SUPPORT_LINK = /(^|\s)g\.co\/.*$/i;

/**
 * Drop the first "*" and everything after it ("AMAZON*52Bq" -> "AMAZON"), except after a payment processor,
 * where the store name follows the "*" ("SQ *BLUE BOTTLE" -> "BLUE BOTTLE"),
 * and Google, where both parts are kept ("GOOGLE *YOUTUBE" -> "GOOGLE YOUTUBE"). Never blanks out non-empty text.
 */
export function cleanMerchant(text: string): string {
  const star = text.indexOf("*");
  if (star < 0) return text;
  const before = text.slice(0, star).trim();
  if (!before) return text;
  const after = text.slice(star).replace(/^[*\s]+/, "");

  const google = GOOGLE_PREFIX.exec(before);
  if (google) return `${google[1]} ${cleanMerchant(after).replace(GOOGLE_SUPPORT_LINK, "")}`.trim();

  if (PROCESSOR_PREFIX.test(before)) return cleanMerchant(after) || before;
  return before;
}
