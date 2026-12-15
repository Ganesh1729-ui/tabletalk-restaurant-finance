import Decimal from "decimal.js";
/** Parse spreadsheet numeric cells without discarding their original values. */
export function numeric(v: unknown): Decimal | null {
  if (v === null || v === undefined || v === "" || typeof v === "boolean")
    return null;
  if (Decimal.isDecimal(v)) return v.isFinite() ? v : null;
  let s = String(v)
    .trim()
    .replace(/\u2212/g, "-")
    .replace(/^(?:INR|Rs\.?)\s*/i, "")
    .replace(/[₹,\s]/g, "");
  if (/^\(.*\)$/.test(s)) s = "-" + s.slice(1, -1);
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)) return null;
  try {
    const n = new Decimal(s);
    return n.isFinite() ? n : null;
  } catch {
    return null;
  }
}
