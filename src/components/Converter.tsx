"use client";

import { useMemo, useRef, useState } from "react";
import {
  analyze,
  columnLabels,
  EXPORT_TARGETS,
  extract,
  FIELD_LABELS,
  toCsv,
  totals,
  type DateFormat,
  type ExportTarget,
  type Field,
  type OutputDateFormat,
  type ParseConfig,
} from "@/lib/parser";
import { readStatementFile } from "@/lib/parser/read";

const PREVIEW_LIMIT = 100;

const fmtMoney = (n: number) =>
  n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function Converter() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<string[][] | null>(null);
  const [config, setConfig] = useState<ParseConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<ExportTarget>("qbo3");
  const [outDate, setOutDate] = useState<OutputDateFormat>("MM/DD/YYYY");
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function load(file: File) {
    setError(null);
    try {
      const parsed = await readStatementFile(file);
      const proposed = analyze(parsed);
      setRows(parsed);
      setConfig(proposed);
      setFileName(file.name);
      setOutDate(proposed.dateFormat === "DMY" ? "DD/MM/YYYY" : "MM/DD/YYYY");
    } catch (e) {
      setRows(null);
      setConfig(null);
      setError(e instanceof Error ? e.message : "Could not read this file.");
    }
  }

  const result = useMemo(() => (rows && config ? extract(rows, config) : null), [rows, config]);
  const labels = useMemo(() => (rows && config ? columnLabels(rows, config) : []), [rows, config]);
  const sums = useMemo(() => (result ? totals(result.transactions) : null), [result]);

  const hasDate = config?.mapping.includes("date");
  const hasMoney = config?.mapping.some((f) => f === "amount" || f === "debit" || f === "credit");

  function setField(col: number, field: Field) {
    if (!config) return;
    // A field can only live in one column, so free it up elsewhere first.
    const mapping = config.mapping.map((f, c) => (c === col ? field : f === field && field !== "ignore" ? "ignore" : f));
    setConfig({ ...config, mapping });
  }

  function download() {
    if (!result || !fileName) return;
    const csv = toCsv(result.transactions, target, outDate);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileName.replace(/\.[^.]+$/, "")}-${target === "xero" ? "xero" : "quickbooks"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function reset() {
    setRows(null);
    setConfig(null);
    setFileName(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="space-y-8">
      {!rows && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files[0];
            if (file) load(file);
          }}
          onClick={() => inputRef.current?.click()}
          className={`cursor-pointer rounded-2xl border-2 border-dashed px-6 py-16 text-center transition ${
            dragging ? "border-emerald-500 bg-emerald-50" : "border-slate-300 bg-white hover:border-slate-400"
          }`}
        >
          <p className="text-lg font-medium text-slate-900">Drop a bank statement here</p>
          <p className="mt-1 text-sm text-slate-500">or click to choose a file · CSV, TXT, XLSX, XLS · up to 10 MB</p>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.txt,.tsv,.xlsx,.xls,.xlsm,.ods,.pdf,.ofx,.qfx,.qbo"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) load(file);
            }}
          />
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {rows && config && result && sums && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-slate-500">File</p>
              <p className="font-medium text-slate-900">{fileName}</p>
            </div>
            <button onClick={reset} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">
              Convert another file
            </button>
          </div>

          <Section step={1} title="Check the columns">
            <p className="mb-3 text-sm text-slate-600">
              {config.headerRowIndex >= 0
                ? `Header found on row ${config.headerRowIndex + 1}. `
                : "No header row found, so columns were guessed from their contents. "}
              Change any column that looks wrong.
            </p>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-left">
                  <tr>
                    {labels.map((label, c) => (
                      <th key={c} className="px-3 py-2 align-top font-medium text-slate-700">
                        <div className="mb-1.5 whitespace-nowrap">{label}</div>
                        <select
                          value={config.mapping[c]}
                          onChange={(e) => setField(c, e.target.value as Field)}
                          className={`w-full rounded border px-2 py-1 font-normal ${
                            config.mapping[c] === "ignore" ? "border-slate-200 text-slate-400" : "border-emerald-400 bg-emerald-50"
                          }`}
                        >
                          {(Object.keys(FIELD_LABELS) as Field[]).map((f) => (
                            <option key={f} value={f}>
                              {FIELD_LABELS[f]}
                            </option>
                          ))}
                        </select>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(config.headerRowIndex + 1, config.headerRowIndex + 4).map((row, r) => (
                    <tr key={r} className="border-t border-slate-100">
                      {labels.map((_, c) => (
                        <td key={c} className="max-w-56 truncate px-3 py-1.5 text-slate-600">
                          {row[c]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-3 text-sm">
              <label className="flex items-center gap-2">
                Dates are
                <select
                  value={config.dateFormat}
                  onChange={(e) =>
                    setConfig({ ...config, dateFormat: e.target.value as DateFormat, dateFormatConfident: true })
                  }
                  className="rounded border border-slate-300 px-2 py-1"
                >
                  <option value="MDY">Month / Day (US)</option>
                  <option value="DMY">Day / Month</option>
                </select>
                {!config.dateFormatConfident && (
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
                    Guessed from ordering, please check
                  </span>
                )}
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={config.decimalComma}
                  onChange={(e) => setConfig({ ...config, decimalComma: e.target.checked })}
                />
                Decimal comma (1.234,56)
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={config.invertSigns}
                  onChange={(e) => setConfig({ ...config, invertSigns: e.target.checked })}
                />
                Flip signs (credit card statements)
              </label>
            </div>
          </Section>

          <Section step={2} title="Preview">
            {(!hasDate || !hasMoney) && (
              <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                Pick a {!hasDate ? "Date" : ""}
                {!hasDate && !hasMoney ? " and an " : ""}
                {!hasMoney ? "Amount (or Debit/Credit)" : ""} column above.
              </div>
            )}
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Transactions" value={String(result.transactions.length)} />
              <Stat label="Money in" value={fmtMoney(sums.moneyIn)} tone="in" />
              <Stat label="Money out" value={fmtMoney(sums.moneyOut)} tone="out" />
              <Stat label="Net" value={fmtMoney(sums.net)} />
            </div>
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
              <span className="text-slate-600">Merchant names</span>
              <div role="group" aria-label="Merchant names" className="inline-flex overflow-hidden rounded-lg border border-slate-300">
                {[
                  { label: "Cleaned up", value: true },
                  { label: "Original", value: false },
                ].map(({ label, value }) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={config.cleanMerchants === value}
                    onClick={() => setConfig({ ...config, cleanMerchants: value })}
                    className={`px-3 py-1.5 ${
                      config.cleanMerchants === value ? "bg-slate-900 text-white" : "bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-slate-500">Your download will match the version shown here.</span>
            </div>
            <div className="max-h-96 overflow-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-sm">
                <thead className="sticky top-0 bg-slate-50 text-left">
                  <tr>
                    <th className="px-3 py-2 font-medium text-slate-700">Date</th>
                    <th className="px-3 py-2 font-medium text-slate-700">Description</th>
                    <th className="px-3 py-2 text-right font-medium text-slate-700">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {result.transactions.slice(0, PREVIEW_LIMIT).map((t) => (
                    <tr key={t.sourceRow} className="border-t border-slate-100">
                      <td className="whitespace-nowrap px-3 py-1.5 tabular-nums">{t.date}</td>
                      <td className="px-3 py-1.5">{t.description || t.payee}</td>
                      <td
                        className={`whitespace-nowrap px-3 py-1.5 text-right tabular-nums ${
                          t.amount < 0 ? "text-red-700" : "text-emerald-700"
                        }`}
                      >
                        {fmtMoney(t.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {result.transactions.length > PREVIEW_LIMIT && (
              <p className="mt-2 text-xs text-slate-500">
                Showing the first {PREVIEW_LIMIT}. All {result.transactions.length} will be exported.
              </p>
            )}
            {result.skipped.length > 0 && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-slate-600">
                  {result.skipped.length} row{result.skipped.length === 1 ? "" : "s"} skipped
                </summary>
                <ul className="mt-2 space-y-1 text-slate-600">
                  {result.skipped.map((s) => (
                    <li key={s.sourceRow}>
                      <span className="font-medium">Row {s.sourceRow}:</span> {s.reason}{" "}
                      <span className="text-slate-400">({s.raw.slice(0, 80)})</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Section>

          <Section step={3} title="Download">
            <div className="flex flex-wrap items-end gap-4">
              <label className="text-sm">
                <span className="mb-1 block text-slate-600">Format</span>
                <select
                  value={target}
                  onChange={(e) => setTarget(e.target.value as ExportTarget)}
                  className="rounded border border-slate-300 px-2 py-1.5"
                >
                  {(Object.keys(EXPORT_TARGETS) as ExportTarget[]).map((t) => (
                    <option key={t} value={t}>
                      {EXPORT_TARGETS[t]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-slate-600">Date format</span>
                <select
                  value={outDate}
                  onChange={(e) => setOutDate(e.target.value as OutputDateFormat)}
                  className="rounded border border-slate-300 px-2 py-1.5"
                >
                  <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                  <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                  <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                </select>
              </label>
              <button
                onClick={download}
                disabled={result.transactions.length === 0}
                className="rounded-lg bg-emerald-600 px-5 py-2 font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                Download CSV
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Use the date format your QuickBooks or Xero company is set to.
            </p>
          </Section>
        </>
      )}
    </div>
  );
}

function Section({ step, title, children }: { step: number; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs text-white">
          {step}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "in" | "out" }) {
  const color = tone === "in" ? "text-emerald-700" : tone === "out" ? "text-red-700" : "text-slate-900";
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`text-lg font-semibold tabular-nums ${color}`}>{value}</p>
    </div>
  );
}
