import ExcelJS from "exceljs";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";
import type { Cell, Data, Ref, RawRow, Issue } from "./types.ts";

export const DEFAULT_FILE = "Restaurant chain dummy data Sep-Nov 2026.xlsx";
export function scalar(value: ExcelJS.CellValue, cached?: Cell): Cell {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value !== "object") return value;
  if ("result" in value) return scalar(value.result as ExcelJS.CellValue);
  if ("richText" in value) return value.richText.map((v) => v.text).join("");
  if ("text" in value) return value.text;
  if ("error" in value)
    throw new Error(`Workbook contains Excel error ${value.error}`);
  if (("formula" in value || "sharedFormula" in value) && cached !== undefined)
    return cached;
  throw new Error(
    "Uncached Excel formula or unsupported cell type; recalculate the workbook in Excel first.",
  );
}
export const cents = (v: Cell | undefined) => {
  if (v === null || v === undefined || v === "") return 0;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`Invalid monetary value: ${v}`);
  return Math.round(n * 100);
};
export function date(v: Cell | undefined): string {
  if (!v) return "";
  if (typeof v === "number")
    return new Date(Date.UTC(1899, 11, 30) + v * 86400000)
      .toISOString()
      .slice(0, 10);
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})$/);
  if (m)
    return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const named = s.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/);
  if (named) {
    const month =
      [
        "jan",
        "feb",
        "mar",
        "apr",
        "may",
        "jun",
        "jul",
        "aug",
        "sep",
        "oct",
        "nov",
        "dec",
      ].indexOf(named[2].toLowerCase()) + 1;
    if (month)
      return `${named[3]}-${String(month).padStart(2, "0")}-${named[1].padStart(2, "0")}`;
  }
  throw new Error(`Unrecognised date: ${s}`);
}
export const sum = <T>(rows: T[], f: (v: T) => number) =>
  rows.reduce((s, r) => s + f(r), 0);
export const bankMatches = (bank: Data["bank"], utr: string) =>
  utr ? bank.filter((b) => b.utr === utr || b.narration.includes(utr)) : [];
export function ranges(refs: Ref[]) {
  const nums = [...new Set(refs.map((r) => r.row))].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < nums.length; i++) {
    const a = nums[i];
    let b = a;
    while (nums[i + 1] === b + 1) b = nums[++i];
    parts.push(a === b ? `${a}` : `${a}–${b}`);
  }
  return parts.join(", ");
}
export async function loadData(
  filename = process.env.DATA_FILE || DEFAULT_FILE,
): Promise<Data> {
  const buffer = await fs.readFile(filename);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  // ExcelJS omits some cached zero formula results. Recover only caches that
  // actually exist in the OOXML, rather than guessing that a missing cache is 0.
  const zip = await JSZip.loadAsync(buffer);
  const parser = new XMLParser({
    ignoreAttributes: false,
    parseTagValue: false,
    parseAttributeValue: false,
  });
  const array = <T>(v: T | T[] | undefined): T[] =>
    v === undefined ? [] : Array.isArray(v) ? v : [v];
  const wb = parser.parse(await zip.file("xl/workbook.xml")!.async("string"));
  const rels = parser.parse(
    await zip.file("xl/_rels/workbook.xml.rels")!.async("string"),
  );
  const targets = new Map(
    array<any>(rels.Relationships.Relationship).map((r) => [
      r["@_Id"],
      r["@_Target"],
    ]),
  );
  const caches = new Map<string, Map<string, Cell>>();
  for (const sheet of array<any>(wb.workbook.sheets.sheet)) {
    const target = String(targets.get(sheet["@_r:id"]));
    const part = target.startsWith("/")
      ? target.slice(1)
      : path.posix.normalize(`xl/${target}`);
    const raw = parser.parse(await zip.file(part)!.async("string"));
    const values = new Map<string, Cell>();
    for (const r of array<any>(raw.worksheet.sheetData?.row))
      for (const c of array<any>(r.c))
        if (c.f !== undefined && c.v !== undefined) {
          const v = c.v;
          values.set(c["@_r"], c["@_t"] === "str" ? String(v) : Number(v));
        }
    caches.set(sheet["@_name"], values);
  }
  const sheets: Record<string, RawRow[]> = {};
  for (const s of workbook.worksheets) {
    const header = s.name === "Vendor payables" ? 3 : 1;
    const names = (s.getRow(header).values as ExcelJS.CellValue[]).map((v) =>
      scalar(v),
    );
    sheets[s.name] = [];
    s.eachRow((row, n) => {
      if (n <= header) return;
      const values: Record<string, Cell> = {};
      row.eachCell({ includeEmpty: true }, (c, i) => {
        values[String(names[i] || `Column ${i}`)] = scalar(
          c.value,
          caches.get(s.name)?.get(c.address),
        );
      });
      if (Object.values(values).some((v) => v !== null && v !== ""))
        sheets[s.name].push({ row: n, values });
    });
  }
  const required = [
    "Outlets",
    "Daily sales",
    "Aggregator payouts",
    "Vendors",
    "Purchase invoices",
    "Bank statement",
    "Summary",
    "Vendor payables",
    "Catering invoices",
    "Petty cash",
    "Cash-UPI variance",
  ];
  for (const name of required)
    if (!sheets[name]?.length)
      throw new Error(`Required tab missing or empty: ${name}`);
  const outlets = sheets.Outlets.filter(
    (r) => r.values["Outlet code"] !== "CK",
  ).map(({ values: v }) => ({
    code: String(v["Outlet code"]),
    name: String(v.Outlet),
    swiggy: String(v["Swiggy restaurant ID"]),
    zomato: String(v["Zomato restaurant ID"]),
    upi: String(v["UPI MID"]),
    card: String(v["Card MID"]),
  }));
  const outletById = new Map(
    outlets.flatMap((o) => [
      [o.swiggy, o.name],
      [o.zomato, o.name],
    ]),
  );
  const vendors = new Map(
    sheets.Vendors.map(({ values: v }) => [
      String(v["Vendor ID"]),
      String(v["Vendor name"]),
    ]),
  );
  const issues: Issue[] = [];
  const mixed: Ref[] = [];
  const aliases: Ref[] = [];
  const missingGst: Ref[] = [];
  const sales = sheets["Daily sales"].map(({ row, values: v }) => ({
    ref: { sheet: "Daily sales", row },
    date: date(v.Date),
    outlet: String(v.Outlet),
    channel: String(v.Channel),
    orders: Number(v.Orders),
    gross: cents(v["Gross sales"]),
    discount: cents(v.Discounts),
    loyalty: cents(v["Loyalty redeemed"]),
    net: cents(v["Net sales"]),
    gst: cents(v["GST @5%"]),
    billed: cents(v["Total billed"]),
    cash: cents(v.Cash),
    upi: cents(v.UPI),
    card: cents(v.Card),
  }));
  const payouts = sheets["Aggregator payouts"].map(({ row, values: v }) => {
    const outlet = outletById.get(String(v["Restaurant ID"]));
    if (!outlet)
      throw new Error(`Unknown restaurant ID at Aggregator payouts row ${row}`);
    return {
      ref: { sheet: "Aggregator payouts", row },
      id: String(v["Settlement ID"]),
      aggregator: String(v.Aggregator),
      outlet,
      from: date(v["Period from"]),
      to: date(v["Period to"]),
      date: date(v["Payout date"]),
      net: cents(v["Net order value"]),
      commission: cents(v.Commission),
      gst: cents(v["GST on commission (18%)"]),
      penalties: cents(v.Penalties),
      ads: cents(v["Ads / promotions"]),
      tds: cents(v["TDS 194-O"]),
      expected: cents(v["Payout expected"]),
      received: cents(v["Amount received"]),
      receivedBlank: v["Amount received"] == null,
      utr: String(v.UTR || ""),
      status: String(v.Status),
    };
  });
  const invoices = sheets["Purchase invoices"].map(({ row, values: v }) => {
    const ref = { sheet: "Purchase invoices", row };
    const vendor = String(v["Vendor ID"]);
    const name = vendors.get(vendor);
    if (!name)
      throw new Error(`Unknown vendor at Purchase invoices row ${row}`);
    if (
      typeof v["Invoice date"] === "string" &&
      !/^\d{4}-/.test(v["Invoice date"])
    )
      mixed.push(ref);
    if (name !== v["Vendor name (as on bill)"]) aliases.push(ref);
    if (!v["Vendor GSTIN"]) missingGst.push(ref);
    return {
      ref,
      id: String(v["Vendor invoice no"]),
      date: date(v["Invoice date"]),
      vendor,
      name,
      location: String(v["Bill to"]),
      category: String(v.Category),
      total: cents(v["Invoice total"]),
      paid: cents(v["Amount paid"]),
      balance: cents(v["Invoice total"]) - cents(v["Amount paid"]),
      due: date(v["Due date"]),
    };
  });
  const bank = sheets["Bank statement"].map(({ row, values: v }) => ({
    ref: { sheet: "Bank statement", row },
    date: date(v["Txn date"]),
    narration: String(v.Narration || ""),
    utr: String(v["Ref no"] || "").trim(),
    debit: cents(v["Withdrawal (Dr)"]),
    credit: cents(v["Deposit (Cr)"]),
    balance: cents(v.Balance),
  }));
  if (mixed.length)
    issues.push({
      code: "mixed-dates",
      title: "Mixed invoice date formats",
      detail:
        "DD-MM-YYYY text and Excel dates are parsed explicitly. Text dates use the Indian day-first convention.",
      severity: "info",
      count: mixed.length,
      refs: mixed,
    });
  if (aliases.length)
    issues.push({
      code: "vendor-aliases",
      title: "Vendor name variations resolved",
      detail:
        "Bills are matched to the vendor master by Vendor ID. Similar names are never merged by guessing.",
      severity: "info",
      count: aliases.length,
      refs: aliases,
    });
  if (missingGst.length)
    issues.push({
      code: "missing-gstin",
      title: "Purchase bills without a GSTIN",
      detail:
        "Missing GSTINs are disclosed; invoices remain in outstanding totals.",
      severity: "warning",
      count: missingGst.length,
      refs: missingGst,
    });
  const pending = payouts.filter((p) => p.receivedBlank);
  issues.push({
    code: "blank-payouts",
    title: "Unreceived payout amounts are blank",
    detail:
      "Blank amounts mean no cash received in this snapshot. Scheduled payouts after 30 November are not treated as overdue.",
    severity: "warning",
    count: pending.length,
    refs: pending.map((p) => p.ref),
  });
  const noRef = invoices.filter(
    (i) =>
      i.paid > 0 &&
      !sheets["Purchase invoices"].find((r) => r.row === i.ref.row)?.values[
        "Payment ref"
      ],
  );
  if (noRef.length)
    issues.push({
      code: "missing-payment-ref",
      title: "Paid bills without a payment reference",
      detail:
        "Payment status comes from invoice amounts. Bank matching cannot be confirmed where the payment reference is absent.",
      severity: "warning",
      count: noRef.length,
      refs: noRef.map((i) => i.ref),
    });
  const narrationMatched = payouts.filter(
    (p) =>
      p.received > 0 && bankMatches(bank, p.utr).some((b) => b.utr !== p.utr),
  );
  if (narrationMatched.length)
    issues.push({
      code: "bank-ref-alias",
      title: "Settlement UTR is inside bank narration",
      detail:
        "The bank Ref no is a separate NEFT reference. Settlements are matched by the complete UTR contained in narration, never by amount alone.",
      severity: "info",
      count: narrationMatched.length,
      refs: narrationMatched.map((p) => p.ref),
    });
  const checks: Data["checks"] = [];
  const check = (label: string, actual: number, expected: number) =>
    checks.push({ label, actual, expected, passed: actual === expected });
  const summary = workbook.getWorksheet("Summary")!;
  for (let m = 0; m < 3; m++)
    for (let o = 0; o < outlets.length; o++)
      check(
        `${outlets[o].name} ${["Sep", "Oct", "Nov"][m]} net sales`,
        sum(
          sales.filter(
            (s) =>
              s.outlet === outlets[o].name &&
              s.date.startsWith(`2026-${String(m + 9).padStart(2, "0")}`),
          ),
          (s) => s.net,
        ),
        cents(scalar(summary.getCell(5 + o, 2 + m).value)),
      );
  check(
    "Total net sales",
    sum(sales, (s) => s.net),
    cents(scalar(summary.getCell("E13").value)),
  );
  check(
    "Purchase invoice totals",
    sum(invoices, (i) => i.total),
    cents(scalar(summary.getCell("C36").value)),
  );
  check(
    "Vendor outstanding",
    sum(invoices, (i) => i.balance),
    cents(scalar(summary.getCell("B40").value)),
  );
  check(
    "Closing bank balance",
    bank.at(-1)!.balance,
    cents(scalar(summary.getCell("B44").value)),
  );
  check(
    "Bank roll-forward",
    bank[0].balance + sum(bank, (b) => b.credit - b.debit),
    bank.at(-1)!.balance,
  );
  check(
    "Payout formula checks",
    payouts.filter(
      (p) =>
        p.expected !==
        p.net - p.commission - p.gst - p.penalties - p.ads - p.tds,
    ).length,
    0,
  );
  check(
    "Sales arithmetic checks",
    sales.filter(
      (s) =>
        s.net !== s.gross - s.discount - s.loyalty ||
        s.billed !== s.net + s.gst,
    ).length,
    0,
  );
  check(
    "Invoice balance checks",
    invoices.filter(
      (i) =>
        i.balance !==
        cents(
          sheets["Purchase invoices"].find((r) => r.row === i.ref.row)!.values[
            "Balance due"
          ],
        ),
    ).length,
    0,
  );
  check(
    "Settlement to POS checks",
    payouts.filter(
      (p) =>
        p.net !==
        sum(
          sales.filter(
            (s) =>
              s.outlet === p.outlet &&
              s.channel === p.aggregator &&
              s.date >= p.from &&
              s.date <= p.to,
          ),
          (s) => s.net,
        ),
    ).length,
    0,
  );
  check(
    "Payout bank reference checks",
    payouts.filter(
      (p) =>
        p.received > 0 &&
        (bankMatches(bank, p.utr).length !== 1 ||
          sum(bankMatches(bank, p.utr), (b) => b.credit) !== p.received),
    ).length,
    0,
  );
  for (let i = 1; i < bank.length; i++)
    if (
      bank[i].balance !==
      bank[i - 1].balance + bank[i].credit - bank[i].debit
    ) {
      check(
        `Bank row ${bank[i].ref.row} running balance`,
        bank[i].balance,
        bank[i - 1].balance + bank[i].credit - bank[i].debit,
      );
    }
  const unique = (values: string[]) => values.length - new Set(values).size;
  check("Duplicate settlement IDs", unique(payouts.map((p) => p.id)), 0);
  check(
    "Duplicate vendor invoice keys",
    unique(invoices.map((i) => `${i.vendor}|${i.id}`)),
    0,
  );
  const failed = checks.filter((c) => !c.passed);
  if (failed.length)
    issues.push({
      code: "check-failures",
      title: "Reconciliation checks need attention",
      detail: failed.map((f) => f.label).join("; "),
      severity: "warning",
      count: failed.length,
      refs: [],
    });
  return {
    filename: path.basename(filename),
    hash: createHash("sha256").update(buffer).digest("hex"),
    loadedAt: new Date().toISOString(),
    asOf: "2026-11-30",
    outlets,
    sales,
    payouts,
    invoices,
    vendors,
    bank,
    sheets,
    issues,
    checks,
  };
}
