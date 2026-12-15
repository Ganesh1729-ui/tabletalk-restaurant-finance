import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";
import { createHash } from "node:crypto";
import path from "node:path";
import { date } from "./data.ts";
import { numeric } from "./numbers.ts";
import type { Cell, Data, RawRow, ColumnType } from "./types.ts";

function inspectZip(buffer: Buffer) {
  let at = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--)
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      at = i;
      break;
    }
  if (at < 0) throw new Error("This is not a valid XLSX file.");
  const count = buffer.readUInt16LE(at + 10);
  let pos = buffer.readUInt32LE(at + 16),
    total = 0;
  if (count > 2000 || count === 65535)
    throw new Error("Workbook has too many archive entries.");
  for (let i = 0; i < count; i++) {
    if (pos + 46 > buffer.length || buffer.readUInt32LE(pos) !== 0x02014b50)
      throw new Error("Workbook archive is damaged.");
    const size = buffer.readUInt32LE(pos + 24);
    total += size;
    if (size > 16 * 1024 * 1024 || total > 32 * 1024 * 1024)
      throw new Error("Workbook expands beyond the 32 MB processing limit.");
    pos +=
      46 +
      buffer.readUInt16LE(pos + 28) +
      buffer.readUInt16LE(pos + 30) +
      buffer.readUInt16LE(pos + 32);
  }
}
const array = <T>(x: T | T[] | undefined): T[] =>
  x === undefined ? [] : Array.isArray(x) ? x : [x];
export function columnType(name: string, values: Cell[]): ColumnType {
  if (/date|^as of$|received on|period from|period to/i.test(name))
    return "date";
  if (/\b(id|mid|code|phone|account)\b|invoice\s+(no|number)\b/i.test(name))
    return "text";
  const moneyName =
    /amount|sales|revenue|paid|received|payout|value|balance|total|cost|price|discount|commission|penalt|promotions|cash|upi|^card$|^net$|^gross$|gst|cgst|sgst|igst|^tds|withdrawal|deposit|difference|loyalty|collected by aggregator/i.test(
      name,
    ) &&
    !/count|orders|no\.|number|\brate\b|person|manager|employee|contact|address|phone|description|remarks|narration|status|channel|category|method|cashier|(?:paid|received)\s+(?:by|to)|\b(id|mid|code|ref|reference|name)\b/i.test(
      name,
    );
  const present = values.filter((v) => v !== null && v !== "");
  if (!present.length)
    return moneyName
      ? "money"
      : /orders|count|quantity|qty|seats|credit days/i.test(name)
        ? "number"
        : "text";
  if (present.every((v) => typeof v === "boolean")) return "boolean";
  if (
    moneyName ||
    /orders|count|quantity|qty|seats|credit days/i.test(name) ||
    present.every((v) => numeric(v) !== null)
  ) {
    if (
      /(?:gst|tax|interest|discount) rate|percent|margin %|growth %/i.test(name)
    )
      return /rate/i.test(name) &&
        present.every((v) => numeric(v)?.abs().lte(1))
        ? "fraction"
        : "percent";
    if (moneyName) return "money";
    return "number";
  }
  if (
    present.every((v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v))
  )
    return "date";
  return "text";
}
export function describeTables(d: Data) {
  return Object.entries(d.sheets)
    .filter(
      ([name, rows]) =>
        rows.length &&
        (d.generic ||
          !["Readme", "Summary", "Vendor payables", "Bank accounts"].includes(
            name,
          )),
    )
    .map(([name, rows]) => {
      const columns = [...new Set(rows.flatMap((r) => Object.keys(r.values)))];
      return {
        name,
        rows: rows.length,
        columns: Object.fromEntries(
          columns.map((c) => [
            c,
            d.columnTypes?.[name]?.[c] ||
              columnType(
                c,
                rows.slice(0, 100).map((r) => r.values[c]),
              ),
          ]),
        ),
        categories: Object.fromEntries(
          columns
            .filter((c) =>
              /outlet|channel|category|status|location|bill to|aggregator|bill available|^month$|^day$/i.test(
                c,
              ),
            )
            .map((c) => [
              c,
              [
                ...new Set(
                  rows
                    .map((r) => r.values[c])
                    .filter((v) => typeof v === "string"),
                ),
              ].slice(0, 16),
            ]),
        ),
      };
    });
}
export async function readUpload(
  buffer: Buffer,
  filename: string,
): Promise<Data> {
  if (buffer.length > 2 * 1024 * 1024)
    throw new Error("Upload an XLSX file smaller than 2 MB.");
  inspectZip(buffer);
  const zip = await JSZip.loadAsync(buffer);
  if (!zip.file("xl/workbook.xml"))
    throw new Error("Only XLSX workbooks are supported.");
  const parser = new XMLParser({
    ignoreAttributes: false,
    removeNSPrefix: true,
    parseTagValue: false,
    parseAttributeValue: false,
    processEntities: false,
  });
  const meta = parser.parse(await zip.file("xl/workbook.xml")!.async("string"));
  const rels = parser.parse(
    await zip.file("xl/_rels/workbook.xml.rels")!.async("string"),
  );
  const targets = new Map(
    array<any>(rels.Relationships.Relationship).map((r) => [
      r["@_Id"],
      r["@_Target"],
    ]),
  );
  const text = (node: any): string =>
    typeof node === "string"
      ? node
      : node == null
        ? ""
        : typeof node === "number"
          ? String(node)
          : node.t !== undefined
            ? text(node.t)
            : node.r !== undefined
              ? array<any>(node.r)
                  .map((r) => text(r.t))
                  .join("")
              : node["#text"] !== undefined
                ? String(node["#text"])
                : "";
  const sharedPart = zip.file("xl/sharedStrings.xml");
  const shared = sharedPart
    ? array<any>(parser.parse(await sharedPart.async("string")).sst?.si).map(
        text,
      )
    : [];
  const stylePart = zip.file("xl/styles.xml");
  const style = stylePart
    ? parser.parse(await stylePart.async("string")).styleSheet
    : {};
  const formats = new Map(
    array<any>(style?.numFmts?.numFmt).map((f) => [
      Number(f["@_numFmtId"]),
      String(f["@_formatCode"]),
    ]),
  );
  const styles = array<any>(style?.cellXfs?.xf);
  const isDate = (n: number) => {
    const id = Number(styles[n]?.["@_numFmtId"] || 0),
      fmt = String(formats.get(id) || "").replace(/"[^"]*"|\[[^\]]*\]/g, "");
    return (id >= 14 && id <= 22) || /[yd]/i.test(fmt);
  };
  const sheets: Data["sheets"] = {},
    columnTypes: NonNullable<Data["columnTypes"]> = {},
    issues: Data["issues"] = [];
  let cells = 0;
  for (const s of array<any>(meta.workbook.sheets.sheet)) {
    if (["hidden", "veryHidden"].includes(s["@_state"])) continue;
    const sheetName = String(s["@_name"]);
    if (["__proto__", "constructor", "prototype"].includes(sheetName))
      throw new Error("Rename this reserved worksheet name.");
    const target = String(targets.get(s["@_id"] || s["@_r:id"])),
      part = target.startsWith("/")
        ? target.slice(1)
        : path.posix.normalize("xl/" + target);
    const file = zip.file(part);
    if (!file) throw new Error("Worksheet is missing from the archive.");
    const raw = parser.parse(await file.async("string"));
    const parsed: { row: number; values: Map<number, Cell> }[] = [];
    for (const r of array<any>(raw.worksheet?.sheetData?.row)) {
      const values = new Map<number, Cell>();
      const row = Number(r["@_r"]);
      for (const c of array<any>(r.c)) {
        if (++cells > 150000)
          throw new Error(
            "Workbook exceeds 150,000 populated cells. Upload a smaller file.",
          );
        const address = String(c["@_r"]),
          letters = address.match(/^[A-Z]+/)?.[0] || "";
        let col = 0;
        for (const ch of letters) col = col * 26 + ch.charCodeAt(0) - 64;
        if (!col) continue;
        const type = c["@_t"];
        let value: Cell = null;
        if (
          type === "e" ||
          (c.f !== undefined && (c.v === undefined || c.v === ""))
        ) {
          issues.push({
            code: "formula-cache",
            title: "Cell value unavailable",
            detail: `${sheetName}!${address}: fix the cell or recalculate in Excel and upload again.`,
            count: 1,
            severity: "warning",
            refs: [{ sheet: sheetName, row }],
          });
        } else if (type === "s") value = shared[Number(c.v)] ?? null;
        else if (type === "inlineStr") value = text(c.is);
        else if (type === "b") value = String(c.v) === "1";
        else if (type === "str" || type === "d")
          value = c.v === undefined ? null : String(c.v);
        else if (c.v !== undefined && c.v !== "") {
          const n = Number(c.v);
          value = Number.isFinite(n) ? n : String(c.v);
          if (typeof value === "number" && isDate(Number(c["@_s"] || 0)))
            value = date(
              value +
                (["1", "true"].includes(
                  String(meta.workbook.workbookPr?.["@_date1904"]),
                )
                  ? 1462
                  : 0),
            );
        }
        values.set(col, value);
      }
      if ([...values.values()].some((v) => v !== null && v !== ""))
        parsed.push({ row, values });
    }
    let header: (typeof parsed)[number] | undefined,
      best = 0;
    for (const r of parsed.slice(0, 20)) {
      const n = [...r.values.values()].filter(
        (v) => typeof v === "string",
      ).length;
      if (n > best) {
        best = n;
        header = r;
      }
    }
    if (best < 2 || !header) continue;
    const headers = new Map<number, string>(),
      used = new Set<string>();
    for (const [col, v] of header.values) {
      if (v === null || v === "") continue;
      const name = String(v).trim();
      if (["__proto__", "constructor", "prototype"].includes(name))
        throw new Error(`Rename the reserved header ${name}.`);
      if (used.has(name))
        throw new Error(
          `Duplicate header "${name}" in ${sheetName}. Give columns unique names.`,
        );
      used.add(name);
      headers.set(col, name);
    }
    if (headers.size > 80)
      throw new Error("Each table must have at most 80 columns.");
    const rows: RawRow[] = parsed
      .filter((r) => r.row > header!.row)
      .map((r) => ({
        row: r.row,
        values: Object.fromEntries(
          [...headers].map(([col, name]) => [name, r.values.get(col) ?? null]),
        ),
      }))
      .filter((r) =>
        Object.values(r.values).some((v) => v !== null && v !== ""),
      );
    if (!rows.length) continue;
    if (rows.length > 20000)
      throw new Error("Each sheet must have at most 20,000 rows.");
    sheets[sheetName] = rows;
    columnTypes[sheetName] = Object.fromEntries(
      [...headers.values()].map((name) => [
        name,
        columnType(
          name,
          rows.map((r) => r.values[name]),
        ),
      ]),
    );
    for (const r of rows)
      for (const [field, type] of Object.entries(columnTypes[sheetName])) {
        const value = r.values[field];
        if (type !== "date" || value === null || value === "") continue;
        try {
          const iso = date(value);
          const parsed = new Date(iso + "T00:00:00Z");
          if (
            !Number.isFinite(parsed.valueOf()) ||
            parsed.toISOString().slice(0, 10) !== iso
          )
            throw new Error("Invalid date");
          r.values[field] = iso;
        } catch {
          r.values[field] = null;
          issues.push({
            code: "invalid-date",
            title: "Date value unavailable",
            detail: `${sheetName}, row ${r.row}, ${field}: "${value}" is not a valid date. Correct it and upload again.`,
            count: 1,
            severity: "warning",
            refs: [{ sheet: sheetName, row: r.row }],
          });
        }
      }
  }
  if (!Object.keys(sheets).length)
    throw new Error(
      "No tables found. Use a header row with at least two named columns, followed by data.",
    );
  if (Object.keys(sheets).length > 20)
    throw new Error("Upload a workbook with at most 20 data sheets.");
  const dates = Object.entries(sheets)
    .flatMap(([s, rs]) =>
      rs.flatMap((r) =>
        Object.entries(r.values).flatMap(([c, v]) => {
          if (columnTypes[s][c] !== "date" || !v || /due|scheduled/i.test(c))
            return [];
          try {
            return [date(v)];
          } catch {
            return [];
          }
        }),
      ),
    )
    .sort();
  if (!dates.length)
    issues.push({
      code: "cutoff-assumption",
      title: "No observation date found",
      detail:
        "No valid non-due date was found. The UTC upload date is used as the cutoff for ageing; it is not evidence of a transaction period.",
      count: 1,
      severity: "warning",
      refs: [],
    });
  return {
    filename: path.basename(filename),
    hash: createHash("sha256").update(buffer).digest("hex"),
    loadedAt: new Date().toISOString(),
    asOf: dates.at(-1) || new Date().toISOString().slice(0, 10),
    generic: true,
    columnTypes,
    outlets: [],
    sales: [],
    payouts: [],
    invoices: [],
    vendors: new Map(),
    bank: [],
    sheets,
    issues,
    checks: [
      {
        label: "Workbook tables imported",
        passed: true,
        actual: Object.values(sheets).reduce((n, rs) => n + rs.length, 0),
        expected: Object.values(sheets).reduce((n, rs) => n + rs.length, 0),
      },
    ],
  };
}
