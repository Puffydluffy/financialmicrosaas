import Papa from "papaparse";
import * as XLSX from "xlsx";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

const SPREADSHEET_EXT = /\.(xlsx|xlsm|xlsb|xls|ods)$/i;

/** Decode bytes, handling UTF-8/UTF-16 BOMs and falling back to Windows-1252 for legacy bank exports. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Parse CSV/TSV/semicolon text into rows; the delimiter is auto-detected. */
export function parseCsvText(text: string): string[][] {
  const result = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" });
  return result.data.map((row) => row.map((v) => (v ?? "").toString()));
}

function cellText(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.v === undefined || cell.v === null) return "";
  if (cell.t === "n" && typeof cell.v === "number" && cell.z && XLSX.SSF.is_date(cell.z)) {
    const d = XLSX.SSF.parse_date_code(cell.v);
    return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
  }
  if (cell.t === "d" && cell.v instanceof Date) return cell.v.toISOString().slice(0, 10);
  if (cell.t === "n") return String(cell.v);
  return (cell.w ?? String(cell.v)).toString();
}

/** Read the sheet with the most rows from an Excel/ODS workbook. */
export function parseSpreadsheet(bytes: Uint8Array): string[][] {
  // cellNF keeps each cell's number format, which is how we tell date serials from plain numbers.
  const workbook = XLSX.read(bytes, { type: "array", cellNF: true });
  let best: string[][] = [];
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet["!ref"]) continue;
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    const rows: string[][] = [];
    for (let r = range.s.r; r <= range.e.r; r++) {
      const row: string[] = [];
      for (let c = range.s.c; c <= range.e.c; c++) row.push(cellText(sheet[XLSX.utils.encode_cell({ r, c })]));
      if (row.some((v) => v.trim())) rows.push(row);
    }
    if (rows.length > best.length) best = rows;
  }
  return best;
}

export async function readStatementFile(file: File): Promise<string[][]> {
  if (file.size > MAX_FILE_BYTES) throw new Error("File is larger than 10 MB.");
  if (/\.pdf$/i.test(file.name)) {
    throw new Error("PDF statements aren't supported yet. Export CSV or Excel from your bank's website instead.");
  }
  if (/\.(ofx|qfx|qbo)$/i.test(file.name)) {
    throw new Error("OFX/QFX/QBO files can be imported into QuickBooks and Xero directly, so no conversion is needed.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const rows = SPREADSHEET_EXT.test(file.name) ? parseSpreadsheet(bytes) : parseCsvText(decodeText(bytes));
  if (rows.length === 0) throw new Error("No rows found in this file.");
  return rows;
}
