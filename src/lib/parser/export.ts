import type { Transaction } from "./types";

export type ExportTarget = "qbo3" | "qbo4" | "xero";
export type OutputDateFormat = "MM/DD/YYYY" | "DD/MM/YYYY" | "YYYY-MM-DD";

export const EXPORT_TARGETS: Record<ExportTarget, string> = {
  qbo3: "QuickBooks Online: 3-column (Date, Description, Amount)",
  qbo4: "QuickBooks Online: 4-column (Date, Description, Credit, Debit)",
  xero: "Xero: precoded statement (Date, Amount, Payee, Description, Reference)",
};

function formatDate(iso: string, format: OutputDateFormat): string {
  const [y, m, d] = iso.split("-");
  if (format === "MM/DD/YYYY") return `${m}/${d}/${y}`;
  if (format === "DD/MM/YYYY") return `${d}/${m}/${y}`;
  return iso;
}

function money(n: number): string {
  const r = Math.round(n * 100) / 100;
  return (Object.is(r, -0) ? 0 : r).toFixed(2);
}

/** Quote for CSV, and neutralize text that spreadsheet apps would run as a formula. */
function text(value: string): string {
  let v = value.replace(/\s+/g, " ").trim();
  if (/^[=+\-@\t\r]/.test(v) && !/^-?\d/.test(v)) v = `'${v}`;
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function toCsv(transactions: Transaction[], target: ExportTarget, dateFormat: OutputDateFormat): string {
  const lines: string[] = [];
  const date = (t: Transaction) => formatDate(t.date, dateFormat);
  const desc = (t: Transaction) => text(t.description || t.payee);

  if (target === "qbo3") {
    lines.push("Date,Description,Amount");
    for (const t of transactions) lines.push([date(t), desc(t), money(t.amount)].join(","));
  } else if (target === "qbo4") {
    lines.push("Date,Description,Credit,Debit");
    for (const t of transactions) {
      const credit = t.amount > 0 ? money(t.amount) : "";
      const debit = t.amount < 0 ? money(-t.amount) : "";
      lines.push([date(t), desc(t), credit, debit].join(","));
    }
  } else {
    lines.push("Date,Amount,Payee,Description,Reference");
    for (const t of transactions) {
      lines.push([date(t), money(t.amount), text(t.payee), text(t.description), text(t.reference)].join(","));
    }
  }
  return lines.join("\r\n") + "\r\n";
}
