import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { loadData } from "../server/data.ts";
import { planQuestion } from "../server/planner.ts";
import { calculate } from "../server/finance.ts";
import { readUpload } from "../server/workbook.ts";
import { signAnswer, restoreAnswer } from "../server/receipts.ts";
const original = await loadData(),
  reference = JSON.parse(
    await fs.readFile("tests/fixtures/workbook-reference.json", "utf8"),
  );
const ask = async (
  q: string,
  d = original,
  previous?: Awaited<ReturnType<typeof planQuestion>>,
) => calculate(q, await planQuestion(q, d, previous), d);
test("bare summary phrases produce a complete workbook overview without a provider call", async () => {
  const old = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("Overview must not need an AI service");
  };
  try {
    for (const q of [
      "give me summary",
      "summary",
      "Give me a quick summary, please.",
      "Can you summarize the uploaded Excel file?",
      "overview",
      "summarise the data",
    ]) {
      const a = await ask(q);
      assert.equal(a.kind, "overview");
      assert.equal(a.plan.unsupported, undefined);
      assert.equal(a.plan.allTime, true);
      assert.match(a.summary, /Net sales:/);
      assert.match(a.summary, /Vendor outstanding:/);
      assert.match(a.summary, /Latest bank cash:/);
      assert.ok((a.sections?.length || 0) >= 4);
    }
  } finally {
    globalThis.fetch = old;
  }
});
test("overview numbers reconcile with independent source controls and exclude future scheduled payouts", async () => {
  const a = await ask("give me summary");
  const metrics = Object.fromEntries(a.metrics.map((m) => [m.label, m.value]));
  assert.equal(
    metrics["Net sales"],
    Object.values(reference.sales).reduce(
      (s: number, r: any) => s + r.total,
      0,
    ),
  );
  assert.equal(metrics["Vendor outstanding"], reference.outstanding);
  assert.equal(metrics.Overdue, reference.overdue);
  assert.equal(metrics["Latest bank cash"], reference.bankClosing);
  const payouts = a.sections!.find((s) =>
    s.columns.some((c) => c.key === "summary_received"),
  )!;
  for (const r of payouts.rows) {
    const id = String(r.Aggregator),
      expected = Object.values(reference.payouts).reduce(
        (s: number, p: any) => s + p[id].expected,
        0,
      ),
      received = Object.values(reference.payouts).reduce(
        (s: number, p: any) => s + p[id].received,
        0,
      );
    assert.equal(r.summary_expected, expected);
    assert.equal(r.summary_received, received);
  }
  assert.match(a.period, /2026-09-01.*2026-11-30/);
  assert.ok(!a.period.includes("2026-12"));
});
test("explicit summary month and period follow-ups preserve snapshot dates", async () => {
  const a = await ask("Give me October summary");
  assert.equal(a.plan.month, "2026-10");
  assert.equal(
    a.metrics.find((m) => m.label === "Net sales")?.value,
    reference.sales["2026-10"].total,
  );
  assert.match(a.period, /October 2026.*2026-11-30/);
  const b = await ask("And the previous month?", original, a.plan);
  assert.equal(b.plan.month, "2026-09");
  assert.equal(
    b.metrics.find((m) => m.label === "Net sales")?.value,
    reference.sales["2026-09"].total,
  );
  assert.ok(
    b.notes.some((n) =>
      n.includes("Earlier payment snapshots are not reconstructed"),
    ),
  );
});
test("an uploaded workbook changes summary totals and flags incomplete balances", async () => {
  const basic = await readUpload(
      await fs.readFile("public/samples/restaurant-finance-sample.xlsx"),
      "basic.xlsx",
    ),
    changed = await readUpload(
      await fs.readFile("public/samples/restaurant-finance-changed.xlsx"),
      "changed.xlsx",
    );
  const a = await ask("give me summary", basic),
    b = await ask("give me summary", changed);
  assert.equal(
    a.metrics.find((m) => m.label === "Net sales")?.value,
    150000000,
  );
  assert.equal(
    b.metrics.find((m) => m.label === "Net sales")?.value,
    180000000,
  );
  assert.notEqual(a.sourceHash, b.sourceHash);
  const edge = await readUpload(
    await fs.readFile("public/samples/restaurant-year-end-sample.xlsx"),
    "year-end.xlsx",
  );
  const c = await ask("give me summary", edge);
  assert.equal(c.metrics.find((m) => m.label === "Net sales")?.value, 5750075);
  assert.equal(
    c.metrics.find((m) => m.label === "Known vendor outstanding")?.value,
    825065,
  );
  assert.ok(c.notes.some((n) => /could not be evaluated/.test(n)));
  assert.match(c.period, /2026-12-10.*2027-01-25/);
});
test("summary receipts reproduce the same figures and explicit prior-answer summaries keep context", async () => {
  const a = await ask("summary");
  const restored = restoreAnswer(signAnswer(a, original), original);
  assert.deepEqual(restored.metrics, a.metrics);
  assert.deepEqual(restored.summary, a.summary);
  const prior = await ask("How much did Zomato pay us in October?");
  const b = await ask("Summarize that", original, prior.plan);
  assert.equal(b.kind, "aggregator");
  assert.equal(b.plan.month, "2026-10");
  assert.equal(b.metrics[0].value, 230006665);
});
test("summary defaults do not hijack a specific sales question or invent financial fields", async () => {
  const specific = await ask("Give me a sales summary for October");
  assert.equal(specific.kind, "sales");
  const generic = {
    ...original,
    generic: true,
    sales: [],
    payouts: [],
    invoices: [],
    bank: [],
    sheets: {
      Inventory: [
        { row: 2, values: { Item: "Rice", Quantity: 12 } },
        { row: 3, values: { Item: "Milk", Quantity: 5 } },
      ],
    },
    columnTypes: undefined,
  };
  const a = await ask("give me summary", generic);
  assert.equal(a.kind, "overview");
  assert.match(a.summary, /Records 2/);
  assert.equal(
    a.metrics.some((m) => m.type === "money"),
    false,
  );
});
test("a topic follow-up after an overview retains its transaction period", async () => {
  const a = await ask("October overview");
  const b = await ask("What about Swiggy?", original, a.plan);
  assert.equal(b.plan.month, "2026-10");
  assert.equal(b.plan.allTime, false);
  assert.equal(
    b.metrics[0].value,
    reference.payouts["2026-10"].Swiggy.received,
  );
});
