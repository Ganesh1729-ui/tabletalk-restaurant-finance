import { createHmac, timingSafeEqual } from "node:crypto";
import { signingKey } from "./receipts.ts";
import { readUpload } from "./workbook.ts";
import type { Data } from "./types.ts";
const cache = new Map<string, { data: Data; buffer: Buffer }>();
function keep(token: string, value: { data: Data; buffer: Buffer }) {
  cache.delete(token.slice(-43));
  cache.set(token.slice(-43), value);
  if (cache.size > 5) cache.delete(cache.keys().next().value!);
}
export async function importWorkspace(buffer: Buffer, filename: string) {
  const data = await readUpload(buffer, filename);
  const payload = Buffer.concat([
    Buffer.from(JSON.stringify({ filename: data.filename }) + "\n"),
    buffer,
  ]).toString("base64url");
  const token =
    payload +
    "." +
    createHmac("sha256", signingKey()).update(payload).digest("base64url");
  keep(token, { data, buffer });
  return { token, data };
}
export async function resolveWorkspace(token: string) {
  if (typeof token !== "string" || token.length > 2900000)
    throw new Error("Invalid workbook token.");
  const [payload, sig, ...extra] = token.split(".");
  if (!payload || !sig || extra.length)
    throw new Error("Invalid workbook token.");
  const expected = createHmac("sha256", signingKey()).update(payload).digest(),
    actual = Buffer.from(sig, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    throw new Error(
      "Workbook token could not be verified. Upload the Excel file again.",
    );
  const hit = cache.get(sig);
  if (hit) return hit;
  const packed = Buffer.from(payload, "base64url"),
    newline = packed.indexOf(10);
  if (newline < 0 || newline > 1000) throw new Error("Invalid workbook token.");
  const { filename } = JSON.parse(packed.subarray(0, newline).toString("utf8"));
  const buffer = packed.subarray(newline + 1);
  const value = { data: await readUpload(buffer, String(filename)), buffer };
  keep(token, value);
  return value;
}
