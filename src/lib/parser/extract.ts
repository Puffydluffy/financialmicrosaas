import { parseAmount, parseDate, parseDirection, cleanMerchant } from "./normalize";
import type { ExtractResult, Field, ParseConfig, Transaction } from "./types";

const SUMMARY_ROW =
  /^(opening|closing|starting|ending|previous|new|beginning)\s+balance|balance\s+(b\/?f|c\/?f|brought|carried|forward)|^(sub)?total\b/i;

/** Apply a configuration to raw rows, producing clean transactions plus a list of rows that were dropped. */
export function extract(rows: string[][], config: ParseConfig): ExtractResult {
  const col = (f: Field) => config.mapping.indexOf(f);
  const cols = {
    date: col("date"),
    description: col("description"),
    payee: col("payee"),
    reference: col("reference"),
    amount: col("amount"),
    debit: col("debit"),
    credit: col("credit"),
    direction: col("direction"),
  };
  const header = config.headerRowIndex >= 0 ? rows[config.headerRowIndex].join("|").toLowerCase() : null;

  const transactions: Transaction[] = [];
  const skipped: ExtractResult["skipped"] = [];
  let lastTxnRow = -2;

  for (let i = config.headerRowIndex + 1; i < rows.length; i++) {
    const row = rows[i];
    const cell = (c: number) => (c >= 0 ? (row[c] ?? "").trim() : "");
    if (row.every((v) => !v?.trim())) continue;
    const raw = row.map((v) => v?.trim()).filter(Boolean).join(" | ");

    if (header !== null && row.join("|").toLowerCase() === header) {
      skipped.push({ sourceRow: i + 1, reason: "Repeated header", raw });
      continue;
    }

    const dateText = cell(cols.date);
    const date = parseDate(dateText, config.dateFormat);
    const description = cell(cols.description);
    const payee = cell(cols.payee);
    const amount = readAmount(cell, cols, config.decimalComma);

    if (!date) {
      // Wrapped descriptions: a dateless, amountless line right after a transaction continues it.
      const text = description || payee;
      if (amount === null && text && lastTxnRow === i - 1 && !dateText) {
        const prev = transactions[transactions.length - 1];
        prev.description = `${prev.description} ${text}`.trim();
        lastTxnRow = i;
        continue;
      }
      skipped.push({ sourceRow: i + 1, reason: dateText ? `Unrecognized date "${dateText}"` : "No date", raw });
      continue;
    }

    if (SUMMARY_ROW.test(description) || SUMMARY_ROW.test(payee)) {
      skipped.push({ sourceRow: i + 1, reason: "Balance or summary row", raw });
      continue;
    }

    if (amount === null) {
      skipped.push({ sourceRow: i + 1, reason: "No amount", raw });
      continue;
    }

    transactions.push({
      date,
      description,
      payee,
      reference: cell(cols.reference),
      amount: config.invertSigns ? -amount : amount,
      sourceRow: i + 1,
    });
    lastTxnRow = i;
  }

  // Done last so that wrapped continuation lines after a "*" are removed too.
  if (config.cleanMerchants) {
    for (const t of transactions) {
      t.description = cleanMerchant(t.description);
      t.payee = cleanMerchant(t.payee);
    }
  }

  return { transactions, skipped };
}

function readAmount(
  cell: (c: number) => string,
  cols: { amount: number; debit: number; credit: number; direction: number },
  decimalComma: boolean,
): number | null {
  if (cols.amount >= 0) {
    const value = parseAmount(cell(cols.amount), decimalComma);
    if (value === null || cols.direction < 0) return value;
    const sign = parseDirection(cell(cols.direction));
    return sign === null ? value : sign * Math.abs(value);
  }
  const debit = parseAmount(cell(cols.debit), decimalComma);
  const credit = parseAmount(cell(cols.credit), decimalComma);
  if (debit === null && credit === null) return null;
  return Math.abs(credit ?? 0) - Math.abs(debit ?? 0);
}

export function totals(transactions: Transaction[]) {
  let moneyIn = 0;
  let moneyOut = 0;
  for (const t of transactions) {
    if (t.amount >= 0) moneyIn += t.amount;
    else moneyOut -= t.amount;
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  return { moneyIn: round(moneyIn), moneyOut: round(moneyOut), net: round(moneyIn - moneyOut) };
}
