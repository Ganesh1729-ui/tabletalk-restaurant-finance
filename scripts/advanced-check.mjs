import assert from "node:assert/strict";
import fs from "node:fs/promises";
const base = process.env.TEST_URL || "http://localhost:3000";
const headers = {
  "Content-Type": "application/json",
  "X-Access-Key": process.env.TEST_ACCESS_KEY || "",
};
const cases = [];
let sourceToken;
async function call(path, payload, receipt) {
  const custom = sourceToken && path !== "/api/workspaces/upload";
  const r = await fetch(base + (custom ? "/api/workspaces/request" : path), {
    method: custom || payload ? "POST" : "GET",
    headers: {
      ...headers,
      ...(!custom && receipt ? { "X-Answer-Receipt": receipt } : {}),
    },
    body: custom
      ? JSON.stringify({
          sourceToken,
          path,
          method: payload ? "POST" : "GET",
          payload,
          receipt,
        })
      : payload
        ? JSON.stringify(payload)
        : undefined,
  });
  assert.equal(r.status, 200, await r.clone().text());
  return r;
}
async function ask(message, contextReceipt) {
  const { answer } = await (
    await call("/api/chat", { message, contextReceipt })
  ).json();
  assert.ok(answer);
  assert.equal(answer.plan.unsupported, undefined, answer.summary);
  cases.push({
    question: message,
    source: answer.sourceFilename,
    summary: answer.summary,
    columns: answer.columns,
    rows: answer.rows,
    sections: answer.sections,
    notes: answer.notes,
  });
  return answer;
}
const meta = await (await call("/api/meta")).json();
assert.equal(meta.checks.filter((c) => c.passed).length, 36);
let a = await ask(
  "Rank outlets by Zomato net sales growth from October to November, worst growth first.",
);
assert.equal(a.rows[0].Outlet, "HSR Layout");
assert.equal(a.rows[0].net_sales_growth, -9.228393);
a = await ask(
  "List the 5 oldest unpaid purchase invoices, with invoice ID, vendor, due date, balance and days overdue.",
);
assert.equal(a.rows.length, 5);
assert.ok(a.rows.every((r) => r["Vendor invoice no"] && r["Due date"]));
a = await ask(
  "For each vendor category, show the first and last due dates of unpaid invoices, invoice count and outstanding balance.",
);
assert.equal(
  a.rows.find((r) => r.Category === "Cleaning & Housekeeping").latest_due,
  "2027-01-14",
);
a = await ask(
  "Show November net sales for Indiranagar and Whitefield by channel, with orders and average order value.",
);
assert.equal(a.rows.length, 10);
assert.equal(a.rows.filter((r) => r.Channel === "Catering").length, 2);
assert.ok(a.columns.some((c) => /average order/i.test(c.label)));
const bytes = await fs.readFile(
    "public/samples/restaurant-year-end-sample.xlsx",
  ),
  form = new FormData();
form.append("workbook", new Blob([bytes]), "restaurant-year-end-sample.xlsx");
const upload = await fetch(base + "/api/workspaces/upload", {
  method: "POST",
  headers: { "X-Access-Key": headers["X-Access-Key"] },
  body: form,
});
assert.equal(upload.status, 200, await upload.clone().text());
sourceToken = (await upload.json()).sourceToken;
a = await ask(
  "Rank outlets by net sales growth from December 2026 to January 2027, excluding catering, worst growth first.",
);
assert.equal(a.rows[0].Outlet, "Market");
assert.equal(a.rows[1].net_sales, 1700045);
assert.equal(a.rows[1].net_sales_previous, 1500030);
a = await ask(
  "Show January 2027 net sales and orders by channel, and average order value. Include refunds, exclude catering.",
);
assert.equal(a.metrics[0].value, 2850045);
assert.equal(
  a.rows.find((r) => r.Channel === "Refund").average_order_value,
  "—",
);
const follow = await ask("And December 2026, excluding catering?", a.receipt);
const average = follow.columns.find((c) => /average|aov/i.test(c.label));
assert.ok(average);
const chan = follow.columns.find((c) => /channel/i.test(c.label));
assert.equal(
  follow.rows.find((r) => r[chan.key] === "Direct")[average.key],
  90001,
);
a = await ask(
  "Show monthly net sales by outlet for December 2026 and January 2027, excluding catering. Group the date into YYYY-MM month.",
);
assert.equal(a.rows.length, 4);
const money = a.columns.find((c) => c.type === "money");
assert.deepEqual(
  a.rows.map((r) => r[money.key]).sort((x, y) => x - y),
  [1150000, 1200000, 1500030, 1700045],
);
a = await ask(
  "Which vendors are overdue and what bank cash remains if we pay their recorded Balance due?",
);
assert.match(a.summary, /cash after paying overdue: unavailable/i);
assert.match(a.notes.join(" "), /additional row/);
assert.equal(a.metrics[0].value, 600065);
a = await ask(
  "Use Invoice total minus Amount paid to calculate outstanding for each invoice. Which vendors are overdue, and how much bank cash remains after paying all overdue balances?",
);
assert.equal(a.metrics[0].value, 1789935);
assert.equal(a.metrics[1].value, 710065);
const pdf = Buffer.from(
  await (
    await call(`/api/answers/${a.id}/pdf`, undefined, a.receipt)
  ).arrayBuffer(),
);
assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
await fs.writeFile("docs/year-end-answer.pdf", pdf);
const csv = await (
  await call(`/api/answers/${a.id}/result.csv`, undefined, a.receipt)
).text();
assert.match(csv, /Latest recorded bank cash/);
assert.match(csv, /"4000.55"/);
assert.match(csv, /"25000.00"/);
assert.doesNotMatch(csv, /NaN/);
await fs.writeFile("docs/year-end-result.csv", csv);
const evidence = await (
  await call(`/api/answers/${a.id}/evidence`, undefined, a.receipt)
).json();
assert.ok(
  evidence.sources.some(
    (s) =>
      s.sheet === "Invoices" &&
      s.rows.some((r) => r.values["Invoice ID"] === "ST-6"),
  ),
);
const doc = await fetch(base + "/documentation.md");
assert.equal(doc.status, 200);
const documentation = await doc.text();
assert.match(documentation, /# TableTalk/);
assert.match(documentation, /Telegram/);
assert.match(documentation, /17,899.35/);
await fs.writeFile(
  "docs/advanced-tests.json",
  JSON.stringify(
    { url: base, checkedAt: new Date().toISOString(), cases },
    null,
    2,
  ),
);
console.log(
  "PASS original growth/invoice/date/AOV questions; year-end upload, refunds, weighted averages, follow-up, monthly grouping, incomplete-data refusal, calculated cash, PDF, result CSV, evidence, documentation.",
);
