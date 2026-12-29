import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { analyze, detectDateFormat, extract, parseAmount, parseDate, toCsv } from ".";
import { cleanMerchant } from "./normalize";
import { decodeText, parseCsvText, parseSpreadsheet } from "./read";

const sample = (name: string) =>
  parseCsvText(decodeText(new Uint8Array(readFileSync(join(__dirname, "../../../samples", name)))));

describe("parseAmount", () => {
  it.each([
    ["45.00", 45],
    ["-45.00", -45],
    ["(45.00)", -45],
    ["45.00-", -45],
    ["$1,234.56", 1234.56],
    ["-$1,234.56", -1234.56],
    ["£(20.00)", -20],
    ["45.00 DR", -45],
    ["45.00CR", 45],
    ["USD 12", 12],
    ["1'234.50", 1234.5],
    ["", null],
    ["n/a", null],
  ])("%s -> %s", (input, expected) => expect(parseAmount(input)).toBe(expected));

  it("handles decimal commas", () => {
    expect(parseAmount("1.234,56", true)).toBe(1234.56);
    expect(parseAmount("-45,9 €", true)).toBe(-45.9);
  });
});

describe("parseDate", () => {
  it.each([
    ["2026-03-15", "MDY", "2026-03-15"],
    ["03/04/2026", "MDY", "2026-03-04"],
    ["03/04/2026", "DMY", "2026-04-03"],
    ["3.4.26", "DMY", "2026-04-03"],
    ["15 Mar 2026", "MDY", "2026-03-15"],
    ["15-MAR-26", "MDY", "2026-03-15"],
    ["March 15, 2026", "DMY", "2026-03-15"],
    ["Sept 1 2026", "MDY", "2026-09-01"],
    ["20260315", "MDY", "2026-03-15"],
    ["2026-03-15T10:22:00Z", "MDY", "2026-03-15"],
    ["03/15/2026 2:45 PM", "MDY", "2026-03-15"],
    ["Mon, 16 Mar 2026", "MDY", "2026-03-16"],
    ["02/30/2026", "MDY", null],
    ["Opening balance", "MDY", null],
  ] as const)("%s (%s) -> %s", (input, fmt, expected) => expect(parseDate(input, fmt)).toBe(expected));
});

describe("cleanMerchant", () => {
  it.each([
    ["amazon*52Bq", "amazon"],
    ["AMAZON.COM*AB12CD AMZN.COM/BILL WA", "AMAZON.COM"],
    ["SQ *BLUE BOTTLE", "BLUE BOTTLE"],
    ["PAYPAL *SPOTIFY", "SPOTIFY"],
    ["TST* JOE'S DINER", "JOE'S DINER"],
    ["PAYPAL *STORE*99", "STORE"],
    ["POS PURCHASE SQ *BLUE BOTTLE", "BLUE BOTTLE"],
    ["PAYPAL *", "PAYPAL"],
    ["MOSQ*123", "MOSQ"],
    ["GOOGLE *YOUTUBE", "GOOGLE YOUTUBE"],
    ["Google*Storage", "Google Storage"],
    ["GOOGLE *YouTubePremium g.co/helppay# CA", "GOOGLE YouTubePremium"],
    ["GOOGLE *ADS*52Bq", "GOOGLE ADS"],
    ["POS PURCHASE GOOGLE *YOUTUBE", "GOOGLE YOUTUBE"],
    ["PAYPAL *GOOGLE *YOUTUBE", "GOOGLE YOUTUBE"],
    ["GOOGLE *g.co/helppay# CA", "GOOGLE"],
    ["GOOGLE *", "GOOGLE"],
    ["NOTGOOGLE*123", "NOTGOOGLE"],
    ["STARBUCKS STORE 1234", "STARBUCKS STORE 1234"],
    ["*PENDING", "*PENDING"],
    ["", ""],
  ])("%s -> %s", (input, expected) => expect(cleanMerchant(input)).toBe(expected));

  it("cleans payee and description, including wrapped lines, but not reference", () => {
    const rows = [
      ["Date", "Payee", "Description", "Reference", "Amount"],
      ["2026-03-14", "Amazon*52Bq", "AMAZON*52Bq", "A*1", "-10.00"],
      ["", "", "SEATTLE WA", "", ""],
      ["2026-03-15", "Shell", "Fuel", "A*2", "-20.00"],
    ];
    expect(extract(rows, analyze(rows)).transactions).toMatchObject([
      { payee: "Amazon", description: "AMAZON", reference: "A*1" },
      { payee: "Shell", description: "Fuel", reference: "A*2" },
    ]);
  });

  it("keeps the original text, in the preview and the CSV, when cleaning is turned off", () => {
    const rows = [
      ["Date", "Payee", "Description", "Amount"],
      ["2026-03-14", "Amazon*52Bq", "AMAZON*52Bq", "-10.00"],
      ["", "", "SEATTLE WA", ""],
    ];
    const config = analyze(rows);
    expect(config.cleanMerchants).toBe(true);
    const { transactions } = extract(rows, { ...config, cleanMerchants: false });
    expect(transactions).toMatchObject([{ payee: "Amazon*52Bq", description: "AMAZON*52Bq SEATTLE WA" }]);
    expect(toCsv(transactions, "qbo3", "MM/DD/YYYY")).toContain("03/14/2026,AMAZON*52Bq SEATTLE WA,-10.00");
  });
});

describe("Google charges, from file to download", () => {
  it("cleans the exported CSV", () => {
    const rows = parseCsvText(
      "Date,Description,Amount\n03/14/2026,GOOGLE *YouTubePremium g.co/helppay# CA,-13.99\n03/15/2026,AMAZON*52Bq,-20.00\n",
    );
    const { transactions } = extract(rows, analyze(rows));
    expect(toCsv(transactions, "qbo3", "MM/DD/YYYY").trim().split("\r\n")).toEqual([
      "Date,Description,Amount",
      "03/14/2026,GOOGLE YouTubePremium,-13.99",
      "03/15/2026,AMAZON,-20.00",
    ]);
  });
});

describe("detectDateFormat", () => {
  it("is confident when a day exceeds 12", () => {
    expect(detectDateFormat(["01/03/2026", "15/03/2026"])).toEqual({ format: "DMY", confident: true });
    expect(detectDateFormat(["03/01/2026", "03/15/2026"])).toEqual({ format: "MDY", confident: true });
  });

  it("uses date ordering when every value is ambiguous", () => {
    // Read as DMY these are Mar 1, Mar 2, Mar 5 (sorted); as MDY they jump Jan -> Feb -> May.
    const result = detectDateFormat(["01/03/2026", "02/03/2026", "05/03/2026", "05/03/2026", "06/03/2026", "01/04/2026"]);
    expect(result).toEqual({ format: "DMY", confident: false });
  });
});

describe("US Chase-style export", () => {
  const rows = sample("us-checking-chase-style.csv");
  const config = analyze(rows);
  const { transactions, skipped } = extract(rows, config);

  it("maps Description (not Details) and Posting Date", () => {
    expect(config.mapping.slice(0, 7)).toEqual([
      "ignore", "date", "description", "amount", "ignore", "balance", "reference",
    ]);
    expect(config.dateFormat).toBe("MDY");
  });

  it("extracts all transactions with correct signs", () => {
    expect(skipped).toEqual([]);
    expect(transactions.map((t) => t.amount)).toEqual([-6.45, 2150, -850, -1204.99, -1, 75.5]);
    expect(transactions[2].reference).toBe("1042");
  });

  it("exports QuickBooks 3-column with formula injection neutralized", () => {
    const csv = toCsv(transactions, "qbo3", "MM/DD/YYYY").split("\r\n");
    expect(csv[0]).toBe("Date,Description,Amount");
    expect(csv[1]).toBe("03/02/2026,STARBUCKS STORE 1234 SEATTLE WA,-6.45");
    expect(csv[4]).toBe("03/09/2026,AMAZON.COM,-1204.99");
    expect(csv[5]).toBe(`03/15/2026,"'=HYPERLINK(""http://evil"")",-1.00`);
  });
});

describe("UK statement with preamble, Paid out/Paid in, wrapped lines and footer", () => {
  const rows = sample("uk-current-account-preamble.csv");
  const config = analyze(rows);
  const { transactions, skipped } = extract(rows, config);

  it("finds the header below the preamble", () => {
    expect(config.headerRowIndex).toBe(4);
    expect(config.mapping).toEqual(["date", "ignore", "description", "debit", "credit", "balance"]);
    expect(config.dateFormat).toBe("DMY");
    expect(config.dateFormatConfident).toBe(true);
  });

  it("extracts transactions and drops balances and repeated headers", () => {
    expect(transactions.map((t) => [t.date, t.amount])).toEqual([
      ["2026-03-02", -45.2],
      ["2026-03-04", 1250],
      ["2026-03-05", -82],
      ["2026-03-14", -1100],
      ["2026-03-21", -20],
    ]);
    expect(transactions[2].description).toBe("BRITISH GAS REF 99887766 MARCH");
    expect(skipped.map((s) => s.reason)).toEqual([
      "Balance or summary row",
      "Repeated header",
      "Balance or summary row",
    ]);
  });

  it("exports QuickBooks 4-column and Xero", () => {
    const qbo4 = toCsv(transactions, "qbo4", "DD/MM/YYYY").split("\r\n");
    expect(qbo4[0]).toBe("Date,Description,Credit,Debit");
    expect(qbo4[1]).toBe("02/03/2026,TESCO STORES 3297,,45.20");
    expect(qbo4[2]).toBe("04/03/2026,CLIENT INVOICE 0042,1250.00,");

    const xero = toCsv(transactions, "xero", "DD/MM/YYYY").split("\r\n");
    expect(xero[0]).toBe("Date,Amount,Payee,Description,Reference");
    expect(xero[1]).toBe("02/03/2026,-45.20,,TESCO STORES 3297,");
  });
});

describe("headerless European semicolon file", () => {
  const rows = sample("eu-headerless-semicolon.csv");
  const config = analyze(rows);
  const { transactions } = extract(rows, config);

  it("infers columns from content", () => {
    expect(rows[0]).toHaveLength(5);
    expect(config.headerRowIndex).toBe(-1);
    expect(config.decimalComma).toBe(true);
    expect(config.mapping).toEqual(["date", "description", "amount", "direction", "balance"]);
  });

  it("applies DR/CR to amounts", () => {
    expect(transactions.map((t) => t.amount)).toEqual([-45.9, 3200, -1150, -89.99]);
    expect(transactions[3].date).toBe("2026-03-17");
  });
});

describe("Excel input", () => {
  it("reads real date cells and numbers", () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ["Statement for ACME LLC"],
      [],
      ["Trans. Date", "Merchant", "Memo", "Withdrawals", "Deposits"],
      [new Date(2026, 2, 14), "Shell", "Fuel", 60.5, null],
      [new Date(2026, 2, 16), "Stripe", "Payout", null, 999.99],
    ]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Sheet1");
    const bytes = new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }));

    const rows = parseSpreadsheet(bytes);
    const config = analyze(rows);
    const { transactions } = extract(rows, config);
    expect(config.mapping).toEqual(["date", "payee", "description", "debit", "credit"]);
    expect(transactions).toMatchObject([
      { date: "2026-03-14", payee: "Shell", description: "Fuel", amount: -60.5 },
      { date: "2026-03-16", payee: "Stripe", description: "Payout", amount: 999.99 },
    ]);
  });
});

describe("encoding", () => {
  it("decodes UTF-16 and Windows-1252", () => {
    const utf16 = new Uint8Array([0xff, 0xfe, ...Array.from("Dé").flatMap((c) => [c.charCodeAt(0), 0])]);
    expect(decodeText(utf16)).toBe("Dé");
    expect(decodeText(new Uint8Array([0x43, 0x61, 0x66, 0xe9]))).toBe("Café");
  });
});
