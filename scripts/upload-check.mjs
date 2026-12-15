import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createHash } from "node:crypto";
const base = process.env.TEST_URL || "http://localhost:3000";
let sourceToken;
async function post(path, payload) {
  const r = await fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  assert.equal(r.status, 200, await r.clone().text());
  return r;
}
async function request(path, payload, receipt) {
  return post("/api/workspaces/request", {
    sourceToken,
    path,
    payload,
    receipt,
    method: payload ? "POST" : "GET",
  });
}
async function upload(name) {
  const bytes = await fs.readFile("public/samples/" + name),
    form = new FormData();
  form.append("workbook", new Blob([bytes]), name);
  const r = await fetch(base + "/api/workspaces/upload", {
    method: "POST",
    body: form,
  });
  assert.equal(r.status, 200, await r.clone().text());
  const w = await r.json();
  sourceToken = w.sourceToken;
  assert.equal(w.hash, createHash("sha256").update(bytes).digest("hex"));
  return w;
}
const report = { url: base, date: new Date().toISOString(), cases: [] };
await upload("restaurant-finance-sample.xlsx");
const meta = await (await request("/api/meta")).json();
assert.equal(meta.generic, true);
assert.equal(meta.sheets.length, 4);
assert.equal(meta.asOf, "2026-11-30");
const q =
  "Rank the top 3 outlets by November net sales excluding catering and compare with October as a percentage.";
const first = await (await request("/api/chat", { message: q })).json();
assert.equal(first.answer.rows[0].Outlet, "North");
assert.equal(first.answer.rows[0].net_sales, 35000000);
assert.equal(first.answer.rows[0].net_sales_growth, 75);
report.cases.push({
  question: q,
  workbook: "sample",
  answer: first.answer.rows,
});
const inv = await (
  await request("/api/chat", {
    message:
      "Show unpaid invoices above 50000 rupees that are more than 30 days overdue, grouped by category.",
  })
).json();
assert.deepEqual(inv.answer.rows, [
  { Category: "Produce", outstanding: 7000000, invoices: 1 },
]);
report.cases.push({ question: inv.answer.question, answer: inv.answer.rows });
const ai = await (
  await request("/api/chat", {
    message:
      "What is the average order value by channel in November? Show total net sales and orders. Sort by average order value descending.",
  })
).json();
assert.equal(ai.answer.plan.unsupported, undefined, ai.answer.summary);
const aov = ai.answer.columns.find((c) => /average|aov|avg/i.test(c.label));
assert.ok(aov, "AOV column");
const labels = ai.answer.columns.find((c) => /channel/i.test(c.label));
assert.equal(
  ai.answer.rows.find((r) => r[labels.key] === "Catering")[aov.key],
  160000,
);
report.cases.push({ question: ai.answer.question, answer: ai.answer.rows });
const follow = await (
  await request("/api/chat", {
    message: "And October, excluding catering?",
    contextReceipt: ai.answer.receipt,
  })
).json();
assert.equal(follow.answer.plan.unsupported, undefined, follow.answer.summary);
assert.ok(follow.answer.refs.length);
const ev = await (
  await request(
    `/api/answers/${follow.answer.id}/evidence`,
    undefined,
    follow.answer.receipt,
  )
).json();
assert.ok(
  ev.sources
    .find((s) => s.sheet === "Sales")
    .rows.every(
      (r) =>
        r.values.Date.startsWith("2026-10") && r.values.Channel !== "Catering",
    ),
);
report.cases.push({
  question: follow.answer.question,
  answer: follow.answer.rows,
});
const pdf = await request(
    `/api/answers/${first.answer.id}/pdf`,
    undefined,
    first.answer.receipt,
  ),
  pdfBytes = Buffer.from(await pdf.arrayBuffer());
assert.equal(pdfBytes.subarray(0, 5).toString(), "%PDF-");
await fs.writeFile("docs/uploaded-workbook-answer.pdf", pdfBytes);
const csv = await request(
  `/api/answers/${first.answer.id}/csv`,
  undefined,
  first.answer.receipt,
);
assert.match(await csv.text(), /Sales/);
const workbook = await request("/api/workbook");
assert.equal(
  Buffer.from(await workbook.arrayBuffer())
    .subarray(0, 2)
    .toString(),
  "PK",
);
await upload("restaurant-finance-changed.xlsx");
const changed = await (await request("/api/chat", { message: q })).json();
assert.equal(changed.answer.rows[0].Outlet, "East");
assert.equal(changed.answer.rows[0].net_sales, 54000000);
assert.equal(changed.answer.rows[0].net_sales_growth, 80);
report.cases.push({
  question: q,
  workbook: "changed",
  answer: changed.answer.rows,
});
const stale = await fetch(base + "/api/workspaces/request", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    sourceToken,
    path: `/api/answers/${first.answer.id}/pdf`,
    receipt: first.answer.receipt,
  }),
});
assert.equal(stale.status, 409);
const defaultMeta = await (await fetch(base + "/api/meta")).json();
assert.equal(defaultMeta.counts.sales, 2946);
assert.equal(defaultMeta.generic, false);
await fs.writeFile("docs/upload-tests.json", JSON.stringify(report, null, 2));
console.log(
  "PASS Excel upload, schema, ranking, amount/day filters, AI average, follow-up, PDF, CSV, evidence, workbook download, changed-cell recalculation, stale receipt, and source isolation.",
);
