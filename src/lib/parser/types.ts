/** What a source column means. "ignore" columns are dropped from the output. */
export type Field =
  | "date"
  | "description"
  | "payee"
  | "reference"
  | "amount"
  | "debit"
  | "credit"
  | "direction"
  | "balance"
  | "ignore";

export const FIELD_LABELS: Record<Field, string> = {
  date: "Date",
  description: "Description",
  payee: "Payee",
  reference: "Reference",
  amount: "Amount (signed)",
  debit: "Debit / money out",
  credit: "Credit / money in",
  direction: "DR/CR indicator",
  balance: "Balance",
  ignore: "Ignore",
};

/** Order of the day/month parts in purely numeric dates like 03/04/2026. */
export type DateFormat = "MDY" | "DMY";

/** Everything needed to turn raw rows into transactions. Produced by `analyze`, editable by the user. */
export interface ParseConfig {
  /** Index of the header row in `rows`, or -1 when the file has no header. */
  headerRowIndex: number;
  /** One entry per column. */
  mapping: Field[];
  dateFormat: DateFormat;
  /** False when the day/month order could not be proven from the data. */
  dateFormatConfident: boolean;
  /** True for European-style amounts such as 1.234,56. */
  decimalComma: boolean;
  /** Flip every sign, e.g. for credit card exports where charges are positive. */
  invertSigns: boolean;
  /** Strip "*" codes from descriptions and payees (AMAZON*52Bq -> AMAZON). False keeps the bank's original text. */
  cleanMerchants: boolean;
}

export interface Transaction {
  /** ISO yyyy-mm-dd. */
  date: string;
  description: string;
  payee: string;
  reference: string;
  /** Positive = money in, negative = money out. */
  amount: number;
  /** 1-based row number in the source file, for tracing problems. */
  sourceRow: number;
}

export interface SkippedRow {
  sourceRow: number;
  reason: string;
  raw: string;
}

export interface ExtractResult {
  transactions: Transaction[];
  skipped: SkippedRow[];
}
