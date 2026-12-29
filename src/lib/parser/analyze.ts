import { detectDateFormat, detectDecimalComma, parseAmount, parseDate, parseDirection } from "./normalize";
import type { Field, ParseConfig } from "./types";

type MappedField = Exclude<Field, "ignore">;

/** Known header spellings, compared after lowercasing and stripping everything but letters/digits. */
const SYNONYMS: Record<MappedField, string[]> = {
  date: [
    "date", "txndate", "transactiondate", "transdate", "trandate", "posted", "posteddate", "postingdate",
    "postdate", "bookingdate", "bookeddate", "valuedate", "effectivedate", "datum", "fecha",
  ],
  description: [
    "description", "desc", "details", "transactiondetails", "transactiondescription", "memo", "narrative",
    "narration", "particulars", "text", "remarks", "transaction", "originaldescription",
  ],
  payee: ["payee", "merchant", "merchantname", "name", "counterparty", "beneficiary", "vendor", "payeename"],
  reference: [
    "reference", "ref", "refno", "referencenumber", "checknumber", "chequenumber", "checkno", "chequeno",
    "check", "cheque", "transactionid", "fitid", "id",
  ],
  amount: [
    "amount", "amt", "txnamount", "transactionamount", "value", "netamount", "sum", "betrag", "importe",
  ],
  debit: [
    "debit", "debits", "debitamount", "withdrawal", "withdrawals", "withdrawalamount", "moneyout", "paidout",
    "outflow", "payments", "charges", "dr", "spent",
  ],
  credit: [
    "credit", "credits", "creditamount", "deposit", "deposits", "depositamount", "moneyin", "paidin",
    "inflow", "receipts", "cr", "received",
  ],
  direction: [
    "drcr", "crdr", "debitcredit", "creditdebit", "dc", "cd", "indicator", "drcrindicator", "type",
    "transactiontype", "txntype",
  ],
  balance: ["balance", "runningbalance", "closingbalance", "availablebalance", "ledgerbalance", "bal"],
};

const FIELDS = Object.keys(SYNONYMS) as MappedField[];

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]/g, "");
}

/**
 * ~1 for an exact synonym (earlier synonyms rank slightly higher, so "Description" beats "Details"),
 * 0.5–0.9 for a header that contains one, 0 otherwise.
 */
function headerScore(header: string, field: MappedField): number {
  const n = normalizeHeader(header);
  if (!n) return 0;
  let best = 0;
  for (const [i, kw] of SYNONYMS[field].entries()) {
    if (kw === n) return 1 - i * 0.001;
    if (kw.length >= 4 && n.includes(kw)) best = Math.max(best, 0.5 + (0.4 * kw.length) / n.length);
  }
  return best;
}

function bestField(header: string): { field: MappedField; score: number } | null {
  let best: { field: MappedField; score: number } | null = null;
  for (const field of FIELDS) {
    const score = headerScore(header, field);
    if (score > 0 && (!best || score > best.score)) best = { field, score };
  }
  return best;
}

/** Find the header row among the first rows, skipping bank preambles (account name, address, period...). */
function findHeaderRow(rows: string[][]): number {
  let bestIndex = -1;
  let bestScore = 0;
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const matched = new Map<MappedField, number>();
    for (const cell of rows[i]) {
      const b = bestField(cell);
      if (b && b.score >= 0.6) matched.set(b.field, Math.max(matched.get(b.field) ?? 0, b.score));
    }
    const hasDate = matched.has("date");
    const hasMoney = matched.has("amount") || matched.has("debit") || matched.has("credit");
    if (matched.size < 2 || !(hasDate || hasMoney)) continue;
    const score = [...matched.values()].reduce((a, b) => a + b, 0);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  }
  return bestIndex;
}

/** Map header cells to fields; each field goes to at most one column (its strongest match). */
function mapHeaders(headers: string[]): Field[] {
  const mapping: Field[] = headers.map(() => "ignore");
  const scores = headers.map(() => 0);
  headers.forEach((h, col) => {
    const b = bestField(h);
    if (b && b.score >= 0.5) {
      mapping[col] = b.field;
      scores[col] = b.score;
    }
  });
  for (const field of FIELDS) {
    const cols = mapping.flatMap((f, c) => (f === field ? [c] : []));
    if (cols.length < 2) continue;
    const keep = cols.reduce((a, b) => (scores[b] > scores[a] ? b : a));
    for (const c of cols) if (c !== keep) mapping[c] = "ignore";
  }
  return mapping;
}

interface ColumnStats {
  filled: number;
  dates: number;
  numbers: number;
  directions: number;
  textLength: number;
}

function columnStats(rows: string[][], col: number, decimalComma: boolean): ColumnStats {
  const s: ColumnStats = { filled: 0, dates: 0, numbers: 0, directions: 0, textLength: 0 };
  for (const row of rows) {
    const v = (row[col] ?? "").trim();
    if (!v) continue;
    s.filled++;
    if (parseDate(v, "MDY") || parseDate(v, "DMY")) s.dates++;
    else if (/^[^a-z]*$/i.test(v.replace(/\b(usd|eur|gbp|cad|aud|nzd|dr|cr)\b/gi, "")) && parseAmount(v, decimalComma) !== null) s.numbers++;
    if (parseDirection(v) !== null) s.directions++;
    if (/[a-z]/i.test(v)) s.textLength += v.length;
  }
  return s;
}

/** Fill in fields the headers didn't give us by looking at what the columns contain. */
function inferFromContent(data: string[][], mapping: Field[], decimalComma: boolean): Field[] {
  const m = [...mapping];
  const has = (f: Field) => m.includes(f);
  const free = () => m.flatMap((f, c) => (f === "ignore" ? [c] : []));
  const sample = data.slice(0, 300);
  const rowCount = Math.max(sample.length, 1);
  const stats = m.map((_, c) => columnStats(sample, c, decimalComma));

  if (!has("date")) {
    const col = free()
      .filter((c) => stats[c].filled > 0 && stats[c].dates / stats[c].filled >= 0.6)
      .sort((a, b) => stats[b].dates - stats[a].dates)[0];
    if (col !== undefined) m[col] = "date";
  }

  if (!has("amount") && !has("debit") && !has("credit")) {
    const numeric = free().filter((c) => stats[c].filled > 0 && stats[c].numbers / stats[c].filled >= 0.8);
    const full = numeric.filter((c) => stats[c].filled / rowCount >= 0.8);
    const sparse = numeric.filter((c) => stats[c].filled / rowCount < 0.8);
    if (full.length >= 1) {
      m[full[0]] = "amount";
      if (full.length >= 2 && !has("balance")) m[full[full.length - 1]] = "balance";
    } else if (sparse.length >= 2) {
      m[sparse[0]] = "debit";
      m[sparse[1]] = "credit";
    }
  }

  if (has("amount") && !has("direction")) {
    const col = free().find((c) => stats[c].filled > 0 && stats[c].directions / stats[c].filled >= 0.9);
    if (col !== undefined) m[col] = "direction";
  }

  if (!has("description")) {
    const col = free()
      .filter((c) => stats[c].textLength / rowCount >= 3)
      .sort((a, b) => stats[b].textLength - stats[a].textLength)[0];
    if (col !== undefined) m[col] = "description";
  }

  // "Type" columns often hold POS/ACH/etc. rather than DR/CR; only trust ones that really are indicators.
  const dir = m.indexOf("direction");
  if (dir >= 0 && (stats[dir].filled === 0 || stats[dir].directions / stats[dir].filled < 0.9)) m[dir] = "ignore";

  return m;
}

/** Inspect raw rows and propose a configuration. */
export function analyze(rows: string[][]): ParseConfig {
  const headerRowIndex = findHeaderRow(rows);
  const width = Math.max(0, ...rows.map((r) => r.length));
  const headers = headerRowIndex >= 0 ? rows[headerRowIndex] : [];
  const headerMapping = Array.from({ length: width }, (_, c) => headers[c] ?? "");
  const data = rows.slice(headerRowIndex + 1);

  let mapping = mapHeaders(headerMapping);
  const moneyCols = mapping.flatMap((f, c) => (["amount", "debit", "credit", "balance"].includes(f) ? [c] : []));
  const moneyValues = (moneyCols.length ? moneyCols : mapping.map((_, c) => c)).flatMap((c) =>
    data.slice(0, 300).map((r) => r[c] ?? ""),
  );
  const decimalComma = detectDecimalComma(moneyValues);
  mapping = inferFromContent(data, mapping, decimalComma);

  const dateCol = mapping.indexOf("date");
  const { format, confident } = detectDateFormat(dateCol >= 0 ? data.map((r) => r[dateCol] ?? "") : []);

  return {
    headerRowIndex,
    mapping,
    dateFormat: format,
    dateFormatConfident: confident,
    decimalComma,
    invertSigns: false,
    cleanMerchants: true,
  };
}

/** Header labels for display; synthesizes "Column N" for headerless files. */
export function columnLabels(rows: string[][], config: ParseConfig): string[] {
  const header = config.headerRowIndex >= 0 ? rows[config.headerRowIndex] : [];
  return config.mapping.map((_, c) => (header[c] ?? "").trim() || `Column ${c + 1}`);
}
