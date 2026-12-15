import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs/promises";
import { loadData } from "../server/data.ts";
import { readUpload } from "../server/workbook.ts";
import { queryDraft } from "../server/query-draft.ts";
import { executeQuery } from "../server/query.ts";
import { analysisSchema } from "../server/query-schema.ts";
import { querySchema } from "../server/query-schema.ts";
import { signAnswer, restoreAnswer } from "../server/receipts.ts";
import { calculate } from "../server/finance.ts";
import { localPlan } from "../server/planner.ts";
const original = await loadData();
const sample = await readUpload(
  await fs.readFile("public/samples/restaurant-finance-sample.xlsx"),
  "sample.xlsx",
);
const run = (q: string, d = sample) => {
  const analysis = queryDraft(q, d);
  assert.ok(analysis);
  return calculate(
    q,
    {
      ...localPlan(q, d),
      intent: "analysis",
      analysis,
      unsupported: undefined,
    },
    d,
  );
};
test("independent sample schema imported, original Excel row numbers preserved", () => {
  assert.deepEqual(Object.keys(sample.sheets), [
    "Sales",
    "Invoices",
    "Bank",
    "Expenses",
  ]);
  assert.equal(sample.sheets.Sales.length, 13);
  assert.equal(sample.asOf, "2026-11-30");
  assert.equal(sample.sheets.Sales[0].row, 2);
});
test("upload mutation changes the winner and comparison, no static totals", async () => {
  const q =
    "Rank the top 3 outlets by November net sales excluding catering and compare with October as a percentage";
  const a = run(q);
  assert.equal(a.rows[0].Outlet, "North");
  assert.equal(a.rows[0].net_sales, 35000000);
  assert.equal(a.rows[0].net_sales_growth, 75);
  assert.equal(a.metrics[0].value, 77000000);
  const changed = await readUpload(
    await fs.readFile("public/samples/restaurant-finance-changed.xlsx"),
    "changed.xlsx",
  );
  const b = run(q, changed);
  assert.equal(b.rows[0].Outlet, "East");
  assert.equal(b.rows[0].net_sales, 54000000);
  assert.equal(b.rows[0].net_sales_growth, 80);
  assert.notEqual(sample.hash, changed.hash);
  assert.equal(b.metrics[0].value, 107000000);
});
test("invoice threshold and overdue age applied before grouping; 30-day boundary excluded", () => {
  const a = run(
    "Show unpaid invoices above 50000 rupees that are more than 30 days overdue grouped by category",
  );
  assert.deepEqual(a.rows, [
    { Category: "Produce", outstanding: 7000000, invoices: 1 },
  ]);
  assert.deepEqual(a.refs, [{ sheet: "Invoices", row: 2 }]);
});
test("all five previously failing original questions have correct scope and numbers", () => {
  const a = run(
    "Rank the top 3 outlets by October net sales excluding catering and compare with September as a percentage",
    original,
  );
  assert.deepEqual(
    a.rows.map((r) => r.Outlet),
    ["Koramangala", "Indiranagar", "Whitefield"],
  );
  assert.equal(a.rows[0].net_sales, 245461900);
  assert.equal(a.rows[0].net_sales_previous, 225044500);
  const b = run(
    "What changed between September and November net sales for Whitefield and Indiranagar?",
    original,
  );
  assert.equal(b.rows.length, 2);
  assert.equal(
    b.rows.find((r) => r.Outlet === "Whitefield")!.net_sales_change,
    -3175900,
  );
  const c = run(
    "Compare both Zomato and Swiggy receipts in October. Show expected, received and missing amounts for each.",
    original,
  );
  assert.equal(c.rows.length, 2);
  for (const row of c.rows) {
    const rs = original.payouts.filter(
      (r) => r.date.startsWith("2026-10") && r.aggregator === row.Aggregator,
    );
    assert.equal(
      row.received,
      rs.reduce((s, r) => s + r.received, 0),
    );
    assert.equal(
      row.gap,
      rs.reduce((s, r) => s + r.expected - r.received, 0),
    );
  }
  const e = run(
    "How much petty cash did Whitefield spend in November, and how much had no bill?",
    original,
  );
  assert.equal(e.rows[0].spend, 338000);
  assert.equal(e.sections![0].rows[0].spend, 164000);
  const f = run(
    "Show unpaid purchase invoices above 50000 rupees that are more than 30 days overdue grouped by vendor category",
    original,
  );
  const rows = original.invoices.filter(
    (i) => i.balance > 5000000 && i.due < "2026-10-31",
  );
  assert.equal(
    f.metrics[0]?.value || 0,
    rows.reduce((s, r) => s + r.balance, 0),
  );
});
test("decimal arithmetic sums fractions exactly, zero denominator remains unavailable", () => {
  const d = {
    ...sample,
    sheets: {
      Fractions: [
        { row: 2, values: { Item: "A", Amount: 0.1, Quantity: 0 } },
        { row: 3, values: { Item: "A", Amount: 0.2, Quantity: 0 } },
      ],
    },
    columnTypes: undefined,
  };
  const a = executeQuery(
    querySchema.parse({
      title: "Fractions",
      sheet: "Fractions",
      aggregates: [
        { as: "total", label: "Total", op: "sum", field: "Amount" },
        { as: "qty", label: "Quantity", op: "sum", field: "Quantity" },
      ],
      calculations: [
        {
          as: "unit",
          label: "Unit",
          op: "divide",
          left: "total",
          right: "qty",
          unit: "money",
        },
      ],
    }),
    d,
  );
  assert.equal(a.rows[0].total, 30);
  assert.equal(a.rows[0].unit, "—");
});
test("comparison period replaces date filters and preserves exclusions", () => {
  const a = run("Compare November sales excluding catering with October");
  assert.equal(
    a.rows.find((r) => r.Outlet === "North")!.net_sales_previous,
    20000000,
  );
  assert.equal(a.rows.find((r) => r.Outlet === "North")!.net_sales, 35000000);
});
test("unknown fields and nonunique joins are rejected instead of double counting", () => {
  assert.throws(
    () =>
      executeQuery(
        querySchema.parse({
          title: "Bad",
          sheet: "Sales",
          groupBy: ["Made up"],
          aggregates: [],
        }),
        sample,
      ),
    /not in/,
  );
  assert.throws(
    () =>
      executeQuery(
        querySchema.parse({
          title: "Bad join",
          sheet: "Invoices",
          joins: [
            {
              sheet: "Sales",
              on: "Vendor",
              target: "Outlet",
              fields: [{ field: "Net sales", as: "Joined sales" }],
            },
          ],
          select: ["Vendor"],
        }),
        sample,
      ),
    /not unique/,
  );
});
test("signed custom answers restore and reject a changed workbook", async () => {
  const a = run("Compare November sales excluding catering with October");
  a.receipt = signAnswer(a, sample);
  assert.deepEqual(restoreAnswer(a.receipt, sample).rows, a.rows);
  assert.throws(
    () => restoreAnswer(a.receipt!, { ...sample, hash: "different" }),
    /workbook has changed/,
  );
});
test("blank or invalid cells cannot silently become a numeric zero", () => {
  const d = {
    ...sample,
    sheets: {
      Amounts: [
        { row: 2, values: { Label: "A", Amount: null } },
        { row: 3, values: { Label: "B", Amount: "unknown" } },
      ],
    },
    columnTypes: {
      Amounts: { Label: "text" as const, Amount: "money" as const },
    },
  };
  const a = executeQuery(
    querySchema.parse({
      title: "Missing",
      sheet: "Amounts",
      aggregates: [{ as: "total", label: "Total", field: "Amount", op: "sum" }],
    }),
    d,
  );
  assert.equal(a.rows[0].total, "—");
  assert.match(a.notes.join(" "), /excluded/);
  assert.equal(a.metrics.length, 0);
});
test("invalid and oversized workbooks fail clearly", async () => {
  await assert.rejects(
    readUpload(Buffer.from("not an xlsx"), "bad.xlsx"),
    /valid XLSX/,
  );
  await assert.rejects(
    readUpload(Buffer.alloc(2 * 1024 * 1024 + 1), "big.xlsx"),
    /smaller than/,
  );
});
test("cross-sheet cash scenario uses latest balance, not summed running balances", () => {
  const analysis = analysisSchema.parse({
    title: "Pay overdue",
    queries: [
      {
        title: "Overdue vendors",
        sheet: "Invoices",
        filters: [
          { field: "Balance due", op: "gt", value: 0 },
          { field: "Due date", op: "lt", value: "2026-11-30" },
        ],
        groupBy: ["Vendor"],
        aggregates: [
          { as: "due", label: "Due", op: "sum", field: "Balance due" },
        ],
      },
      {
        title: "Bank cash",
        sheet: "Bank",
        select: ["Balance"],
        sort: [{ field: "Txn date", direction: "desc" }],
        limit: 1,
      },
    ],
    combinations: [
      {
        label: "Cash after paying overdue",
        op: "subtract",
        left: { query: 1, field: "Balance" },
        right: { query: 0, field: "due" },
        unit: "money",
      },
    ],
  });
  const a = calculate(
    "Pay overdue",
    {
      ...localPlan("Pay overdue", sample),
      intent: "analysis",
      unsupported: undefined,
      analysis,
    },
    sample,
  );
  assert.equal(a.metrics[0].value, 84000000);
  assert.equal(a.sections![0].rows[0].Balance, 100000000);
  assert.match(a.summary, /8,40,000/);
});
test("blank due dates and same-day bank entries stay safe", () => {
  const d = {
    ...sample,
    sheets: {
      Dates: [
        { row: 2, values: { "Due date": null, Amount: 200 } },
        { row: 3, values: { "Due date": "2026-11-29", Amount: 300 } },
      ],
    },
  };
  const a = executeQuery(
    querySchema.parse({
      title: "Age",
      sheet: "Dates",
      derived: [
        {
          as: "age",
          label: "Age",
          op: "days_between",
          left: "$asOf",
          right: "Due date",
          unit: "number",
        },
      ],
      filters: [{ field: "age", op: "gt", value: 0 }],
      aggregates: [{ as: "sum", label: "Amount", op: "sum", field: "Amount" }],
    }),
    d,
  );
  assert.equal(a.rows[0].sum, 30000);
  const b = executeQuery(
    querySchema.parse({
      title: "Last bank row",
      sheet: "Bank",
      select: ["Balance"],
      sort: [{ field: "Txn date", direction: "desc" }],
      limit: 1,
    }),
    {
      ...sample,
      sheets: {
        ...sample.sheets,
        Bank: [
          ...sample.sheets.Bank,
          {
            row: 5,
            values: {
              "Txn date": "2026-11-30",
              Narration: "Closing fee",
              Withdrawal: 100,
              Deposit: 0,
              Balance: 999900,
            },
          },
        ],
      },
    },
  );
  assert.equal(b.rows[0].Balance, 99990000);
});

test("complex results match independent Python OOXML Decimal extraction", async () => {
  const ref = JSON.parse(
    await fs.readFile("tests/fixtures/workbook-reference.json", "utf8"),
  );
  const a = run(
    "Rank the top 3 outlets by October net sales excluding catering and compare with September",
    original,
  );
  for (const r of a.rows) {
    assert.equal(
      r.net_sales,
      ref.advanced.salesWithoutCatering["2026-10"][String(r.Outlet)],
    );
    assert.equal(
      r.net_sales_previous,
      ref.advanced.salesWithoutCatering["2026-09"][String(r.Outlet)],
    );
  }
  const b = run(
    "Show unpaid invoices above 50000 rupees that are more than 30 days overdue grouped by category",
    original,
  );
  assert.deepEqual(
    Object.fromEntries(
      b.rows.map((r) => [
        r.Category,
        { outstanding: r.outstanding, invoices: r.invoices },
      ]),
    ),
    ref.advanced.overdueLargeByCategory,
  );
  const c = run(
    "How much petty cash did Whitefield spend in November and how much had no bill?",
    original,
  );
  assert.equal(c.rows[0].spend, ref.advanced.pettyWhitefieldNovember.total);
  assert.equal(
    c.sections![0].rows[0].spend,
    ref.advanced.pettyWhitefieldNovember.noBill,
  );
});

test("amount and age filters work in either sentence order", () => {
  const a = run(
    "Show unpaid invoices more than 30 days overdue with balance above 50000 rupees grouped by category",
  );
  assert.deepEqual(a.rows, [
    { Category: "Produce", outstanding: 7000000, invoices: 1 },
  ]);
  assert.equal(
    queryDraft(
      "Show unpaid invoices above 50000 rupees and more than 30 days overdue for Fresh Farm",
      sample,
    ),
    undefined,
  );
});
test("a request only for missing bills filters the primary answer", () => {
  const a = run("Show petty cash without bills in November");
  assert.equal(a.rows[0].spend, 130000);
  assert.equal(a.sections!.length, 0);
});
