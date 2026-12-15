import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs/promises";
import { loadData } from "../server/data.ts";
import { readUpload, columnType } from "../server/workbook.ts";
import { numeric } from "../server/numbers.ts";
import { mentionedMonths } from "../server/periods.ts";
import { queryDraft } from "../server/query-draft.ts";
import { analysisSchema, querySchema } from "../server/query-schema.ts";
import { executeQuery, executeAnalysis } from "../server/query.ts";
import { needsAnalysis } from "../server/query-planner.ts";
import { validateRequestScope } from "../server/query-scope.ts";
import { calculate, answerText } from "../server/finance.ts";
import { localPlan } from "../server/planner.ts";
import { resultCsv } from "../server/result-csv.ts";
import { workbookQuestions } from "../src/suggestions.ts";
const original = await loadData(),
  d = await readUpload(
    await fs.readFile("public/samples/restaurant-year-end-sample.xlsx"),
    "restaurant-year-end-sample.xlsx",
  );
const ref = JSON.parse(
  await fs.readFile("tests/fixtures/workbook-reference.json", "utf8"),
);
const ask = (q: string, data = d) => {
  const analysis = queryDraft(q, data);
  assert.ok(analysis, `Expected a local query for: ${q}`);
  return calculate(
    q,
    {
      ...localPlan(q, data),
      intent: "analysis",
      unsupported: undefined,
      analysis,
    },
    data,
  );
};
test("cross-year months retain individual years and infer December before January", () => {
  assert.deepEqual(mentionedMonths("December 2026 to January 2027", d), [
    "2026-12",
    "2027-01",
  ]);
  assert.deepEqual(mentionedMonths("December to January", d), [
    "2026-12",
    "2027-01",
  ]);
  assert.deepEqual(mentionedMonths("last month", d), ["2027-01"]);
  const a = ask(
    "Compare December 2026 sales with January 2027, excluding catering",
  );
  assert.equal(a.plan.analysis!.queries[0].comparison?.label, "2027-01");
  assert.equal(a.rows.find((r) => r.Outlet === "Harbour")!.net_sales, 1500030);
});
test("currency text, Unicode negatives and accounting parentheses preserve exact amounts", () => {
  for (const [v, n] of [
    ["₹ 10,000.10", "10000.1"],
    ["INR 1,500.20", "1500.2"],
    ["Rs. (500.00)", "-500"],
    ["−1,000.25", "-1000.25"],
  ])
    assert.equal(numeric(v)?.toString(), n);
  assert.equal(numeric("N/A"), null);
  assert.equal(d.columnTypes?.Sales["Net sales"], "money");
  assert.equal(d.sheets.Sales[0].values["Net sales"], "₹ 10,000.10");
});
test("growth rankings use growth, and match independent original outlet/channel controls", () => {
  const a = ask(
    "Rank outlets by Zomato net sales growth from October to November, worst growth first.",
    original,
  );
  const values = ref.advanced.outletChannelSales;
  const expected = Object.keys(values["2026-11"]).sort(
    (x, y) =>
      (values["2026-11"][x].Zomato - values["2026-10"][x].Zomato) /
        values["2026-10"][x].Zomato -
      (values["2026-11"][y].Zomato - values["2026-10"][y].Zomato) /
        values["2026-10"][y].Zomato,
  );
  assert.deepEqual(
    a.rows.map((r) => r.Outlet),
    expected,
  );
  assert.equal(a.rows[0].Outlet, "HSR Layout");
  const b = ask(
    "Rank outlets by net sales growth from December 2026 to January 2027, excluding catering, worst growth first.",
  );
  assert.deepEqual(
    b.rows.map((r) => r.Outlet),
    ["Market", "Harbour"],
  );
  assert.equal(b.rows[1].net_sales, 1700045);
  assert.equal(b.rows[1].net_sales_growth, 13.334067);
});
test("oldest unpaid returns invoice details with exact independent IDs/dates/balances", () => {
  const a = ask(
    "List the 5 oldest unpaid purchase invoices, with invoice ID, vendor, due date, balance and days overdue.",
    original,
  );
  assert.equal(a.rows.length, 5);
  assert.deepEqual(
    a.rows.map((r) => ({
      id: r["Vendor invoice no"],
      due: r["Due date"],
      balance: r["Balance due"],
    })),
    ref.advanced.oldestUnpaid,
  );
});
test("date min/max by category matches independent extraction", () => {
  const a = ask(
    "For each vendor category, show the first and last due dates of unpaid invoices, invoice count and outstanding balance.",
    original,
  );
  for (const r of a.rows) {
    const e = ref.advanced.unpaidDateRanges[String(r.Category)];
    assert.equal(r.earliest_due, e.first);
    assert.equal(r.latest_due, e.last);
    assert.equal(r.invoice_count, e.count);
  }
  assert.equal(a.columns.find((c) => c.key === "earliest_due")?.type, "text");
});
test("all channels and requested AOV are present without an unsolicited catering exclusion", () => {
  const a = ask(
    "Show November net sales for Indiranagar and Whitefield by channel, with orders and average order value.",
    original,
  );
  assert.equal(a.rows.length, 10);
  const cater = a.rows.filter((r) => r.Channel === "Catering");
  assert.equal(cater.length, 2);
  for (const r of a.rows)
    assert.equal(
      r.average_order_value,
      Math.round(Number(r.sales) / Number(r.orders)),
    );
});
test("refunds count in net sales while zero-order averages stay unavailable", () => {
  const a = ask(
    "Show January 2027 net sales and orders by channel, and average order value. Include refunds, exclude catering.",
  );
  assert.equal(a.metrics[0].value, 2850045);
  const r = a.rows.find((r) => r.Channel === "Refund")!;
  assert.equal(r.sales, -150025);
  assert.equal(r.orders, 0);
  assert.equal(r.average_order_value, "—");
  assert.equal(
    a.rows.find((r) => r.Channel === "Direct")!.average_order_value,
    100001,
  );
});
test("unknown numeric filter input cannot create a complete cash projection", () => {
  const a = ask(
    "Which vendors are overdue and what bank cash remains if we pay their recorded Balance due?",
  );
  assert.match(a.summary, /cash after paying overdue: unavailable/i);
  assert.equal(
    a.metrics.some((m) => m.label === "Bank cash after paying overdue"),
    false,
  );
  assert.equal(a.metrics[0].value, 600065);
  assert.match(a.notes.join(" "), /1 additional row/);
  assert.ok(a.refs.some((r) => r.sheet === "Invoices" && r.row === 7));
  assert.ok(!a.rows.some((r) => r.Vendor === "Clean Care"));
});
test("an explicitly derived balance includes the missing recorded value and calculates cash", () => {
  const a = ask(
    "Use Invoice total minus Amount paid to calculate outstanding for each invoice. Which vendors are overdue, and how much bank cash remains after paying all overdue balances?",
  );
  assert.equal(a.metrics[0].value, 1789935);
  assert.equal(a.metrics[1].value, 710065);
  assert.equal(
    a.rows.find((r) => r.Vendor === "Clean Care")!.overdue_total,
    110000,
  );
  assert.equal(a.sections![0].rows[0].Balance, 2500000);
});
test("a multi-row detail list cannot be used as a total in a cash combination", () => {
  const analysis = analysisSchema.parse({
    title: "Unsafe cash",
    queries: [
      {
        title: "Invoices",
        sheet: "Invoices",
        select: ["Balance due"],
        limit: 100,
      },
      {
        title: "Bank",
        sheet: "Bank",
        select: ["Balance"],
        sort: [{ field: "Txn date", direction: "desc" }],
        limit: 1,
      },
    ],
    combinations: [
      {
        label: "Cash",
        op: "subtract",
        left: { query: 1, field: "Balance" },
        right: { query: 0, field: "Balance due" },
        unit: "money",
      },
    ],
  });
  assert.throws(
    () =>
      executeAnalysis(
        ask("Rank outlets by January sales excluding catering"),
        analysis,
        d,
      ),
    /Unknown cross-section/,
  );
});
test("monthly grouping and medians calculate from rows, not saved summaries", () => {
  const r = executeQuery(
    querySchema.parse({
      title: "Monthly",
      sheet: "Sales",
      transforms: [{ as: "month", label: "Month", field: "Date", op: "month" }],
      filters: [{ field: "Channel", op: "ne", value: "Catering" }],
      groupBy: ["month", "Outlet"],
      aggregates: [
        { as: "total", label: "Net sales", op: "sum", field: "Net sales" },
      ],
      sort: [
        { field: "month", direction: "asc" },
        { field: "Outlet", direction: "asc" },
      ],
    }),
    d,
  );
  assert.deepEqual(
    r.rows.map((r) => r.total),
    [1500030, 1200000, 1700045, 1150000],
  );
  const median = executeQuery(
    querySchema.parse({
      title: "Median",
      sheet: "Sales",
      filters: [{ field: "Date", op: "lt", value: "2027-01-01" }],
      aggregates: [
        { as: "median", label: "Median", op: "median", field: "Net sales" },
      ],
    }),
    d,
  );
  assert.equal(median.rows[0].median, 650010);
});
test("explicit zero-recorded-receipts policy works when every receipt is blank", () => {
  const data = {
    ...d,
    sheets: {
      Missing: [
        { row: 2, values: { Group: "A", Amount: null } },
        { row: 3, values: { Group: "A", Amount: null } },
      ],
    },
  };
  const q = querySchema.parse({
    title: "Receipts",
    sheet: "Missing",
    aggregates: [
      {
        as: "total",
        label: "Total",
        op: "sum",
        field: "Amount",
        missingAsZero: true,
      },
    ],
  });
  assert.equal(executeQuery(q, data).rows[0].total, 0);
  q.aggregates[0].missingAsZero = false;
  assert.equal(executeQuery(q, data).rows[0].total, "—");
});
test("aggregated results reject raw sort/select fields that would silently do nothing", () => {
  assert.throws(
    () =>
      executeQuery(
        querySchema.parse({
          title: "Bad sort",
          sheet: "Sales",
          groupBy: ["Outlet"],
          aggregates: [
            { as: "total", label: "Total", op: "sum", field: "Net sales" },
          ],
          sort: [{ field: "Date", direction: "asc" }],
        }),
        d,
      ),
    /Unknown result field/,
  );
  assert.throws(
    () =>
      executeQuery(
        querySchema.parse({
          title: "Bad detail",
          sheet: "Sales",
          select: ["Date"],
          aggregates: [
            { as: "total", label: "Total", op: "sum", field: "Net sales" },
          ],
        }),
        d,
      ),
    /Detail fields/,
  );
});
test("scope validation rejects invented exclusions, missing AOV and summed bank balances", () => {
  const a = analysisSchema.parse({
    title: "Extra",
    queries: [
      {
        title: "Sales",
        sheet: "Sales",
        filters: [{ field: "Channel", op: "ne", value: "Catering" }],
        aggregates: [
          { as: "total", label: "Total", op: "sum", field: "Net sales" },
        ],
      },
    ],
  });
  assert.throws(
    () => validateRequestScope("Show January sales", a, d),
    /Unrequested/,
  );
  assert.throws(
    () =>
      validateRequestScope(
        "Show average order value",
        analysisSchema.parse({
          ...a,
          queries: [{ ...a.queries[0], filters: [] }],
        }),
        d,
      ),
    /average order value/,
  );
  assert.throws(
    () =>
      validateRequestScope(
        "Show bank cash",
        analysisSchema.parse({
          title: "Bank",
          queries: [
            {
              title: "Bank",
              sheet: "Bank",
              aggregates: [
                { as: "total", label: "Total", op: "sum", field: "Balance" },
              ],
            },
          ],
        }),
        d,
      ),
    /running balances/,
  );
});
test("result CSV and channel text include all sections and never format unavailable as NaN", () => {
  const a = ask(
    "Show January 2027 net sales and orders by channel, and average order value. Include refunds, exclude catering.",
  );
  a.sections = [
    {
      title: "Additional output",
      columns: [{ key: "note", label: "Note", type: "text" }],
      rows: [{ note: '=HYPERLINK("bad")' }],
      notes: [],
    },
  ];
  const csv = resultCsv(a);
  assert.match(csv, /"-1500.25"/);
  assert.match(csv, /'=HYPERLINK/);
  assert.match(csv, /Additional output/);
  const text = answerText(a);
  assert.match(text, /Additional output/);
  assert.match(text, /unavailable/);
  assert.doesNotMatch(text, /NaN/);
});
test("uploaded workbook suggestions use its schema and date rather than November templates", () => {
  const qs = workbookQuestions({
    asOf: d.asOf,
    tables: Object.entries(d.columnTypes!).map(([name, columns]) => ({
      name,
      rows: d.sheets[name].length,
      columns,
    })),
  });
  assert.ok(qs.length >= 3);
  assert.ok(qs.some((q) => q.description.includes("2027-01")));
  assert.ok(qs.every((q) => !q.prompt.includes("November")));
});

test("GST rate fractions display as percentages while keeping raw factors for tax", () => {
  const a = executeQuery(
    querySchema.parse({
      title: "GST",
      sheet: "Purchase invoices",
      aggregates: [
        {
          as: "average_rate",
          label: "Average GST rate",
          op: "avg",
          field: "GST rate",
        },
      ],
    }),
    original,
  );
  const raw = original.sheets["Purchase invoices"].map((r) =>
    Number(r.values["GST rate"]),
  );
  const expected = (raw.reduce((s, n) => s + n, 0) / raw.length) * 100;
  assert.ok(Math.abs(Number(a.rows[0].average_rate) - expected) < 0.000001);
  assert.equal(a.columns[0].type, "percent");
});

test("financial types preserve text labels and never emit NaN for bad detail amounts", () => {
  assert.equal(columnType("Paid to", ["Local plumber"]), "text");
  assert.equal(columnType("Paid by (cashier)", ["Ravi"]), "text");
  assert.equal(columnType("UPI MID", ["ABC123"]), "text");
  assert.equal(columnType("Balance due", ["N/A"]), "money");
  const a = executeQuery(
    querySchema.parse({
      title: "Missing",
      sheet: "Invoices",
      select: ["Invoice ID", "Balance due"],
    }),
    d,
  );
  assert.equal(a.rows.at(-1)!["Balance due"], "—");
});
test("outlet names match whole phrases rather than the word least", async () => {
  const base = await readUpload(
    await fs.readFile("public/samples/restaurant-finance-sample.xlsx"),
    "basic.xlsx",
  );
  const a = ask(
    "Rank outlets by sales growth from October to November, least growth first",
    base,
  );
  assert.equal(a.rows.length, 3);
  assert.equal(a.rows[0].Outlet, "East");
});

test("date-only follow-ups preserve the complete grouping and AOV calculations", () => {
  const a = ask(
    "Show January 2027 net sales and orders by channel, and average order value. Include refunds, exclude catering.",
  );
  const next = queryDraft("And December 2026, excluding catering?", d, a.plan);
  assert.ok(next);
  const b = calculate("And December 2026", { ...a.plan, analysis: next }, d);
  assert.deepEqual(next.queries[0].groupBy, ["Channel"]);
  assert.equal(
    b.rows.find((r) => r.Channel === "Direct")!.average_order_value,
    90001,
  );
  assert.equal(b.rows.length, 2);
});

test("specific measures route to analysis instead of an unrelated domain report", () => {
  assert.ok(
    needsAnalysis(
      "How much GST is on September purchase invoices by vendor category?",
    ),
  );
  assert.ok(needsAnalysis("Which outlet has the most orders?"));
  assert.ok(needsAnalysis("Which vendors have we paid the most?"));
  assert.equal(
    needsAnalysis("Which vendors haven't we paid, and how much do we owe?"),
    false,
  );
});
