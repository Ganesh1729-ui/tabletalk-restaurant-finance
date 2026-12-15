import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs/promises";
import { loadData, date, bankMatches } from "../server/data.ts";
import { calculate } from "../server/finance.ts";
import { localPlan } from "../server/planner.ts";
import { answerPdf } from "../server/pdf.ts";
import type { Plan } from "../server/types.ts";
const d = await loadData();
const ref = JSON.parse(
  await fs.readFile("tests/fixtures/workbook-reference.json", "utf8"),
);
const ask = (q: string, previous?: Plan) =>
  calculate(q, localPlan(q, d, previous), d);
test("source fixture is from this exact workbook and every control passes", () => {
  assert.equal(d.hash, ref.sha256);
  assert.deepEqual(
    d.checks.filter((c) => !c.passed),
    [],
  );
  assert.equal(d.sales.length, 2946);
  assert.equal(d.payouts.length, 208);
  assert.equal(d.invoices.length, 150);
});
for (const month of ["2026-09", "2026-10", "2026-11"]) {
  test(`all outlet sales and channel totals match independent Decimal extraction for ${month}`, () => {
    const a = ask(`Compare sales for each outlet in ${month}`);
    assert.equal(a.metrics[0].value, ref.sales[month].total);
    assert.equal(a.metrics[1].value, ref.sales[month].orders);
    for (const r of a.rows)
      assert.equal(r.net, ref.sales[month].outlets[String(r.name)]);
    const channels = ask(`Compare sales by channel in ${month}`);
    for (const r of channels.rows)
      assert.equal(r.net, ref.sales[month].channels[String(r.name)]);
  });
  for (const aggregator of ["Zomato", "Swiggy"])
    test(`${aggregator} ${month}: received, expected, each outlet and bank match independent source`, () => {
      const a = ask(
        `Compare ${aggregator} payouts for each outlet in ${month}`,
      );
      const r = ref.payouts[month][aggregator];
      assert.equal(a.metrics[0].value, r.received);
      assert.equal(a.metrics[1].value, r.expected);
      assert.equal(a.metrics[2].value, r.expected - r.received);
      for (const row of a.rows) {
        const expected = r.outlets[String(row.outlet)];
        assert.equal(row.received, expected.received);
        assert.equal(row.expected, expected.expected);
        assert.equal(row.gap, expected.expected - expected.received);
      }
      assert.match(a.summary, /Bank credits match/);
    });
}
test("vendor outstanding, overdue and partial bills match independent Decimal controls", () => {
  const a = ask("Which vendors haven’t we paid, and how much do we owe them?");
  assert.equal(a.metrics[0].value, ref.outstanding);
  assert.equal(a.metrics[1].value, ref.overdue);
  assert.equal(a.metrics[2].value, ref.vendorCount);
  for (const r of a.rows) {
    assert.equal(r.balance, ref.vendors[String(r.id)].balance);
    assert.equal(r.overdue, ref.vendors[String(r.id)].overdue);
  }
  assert.equal(
    a.rows.reduce((s, r) => s + Number(r.balance), 0),
    421121550,
  );
});
test("overdue payment cash scenario uses the same selected invoices", () => {
  const a = ask(
    "Which vendors are overdue, and what happens to cash if we pay them all this week?",
  );
  assert.equal(a.metrics[0].value, ref.overdue);
  assert.equal(a.metrics[1].value, ref.afterOverduePayment);
  assert.equal(a.metrics[2].value, ref.overdueVendorCount);
  assert.ok(
    a.notes.some((n) => n.includes("not a current-week cash forecast")),
  );
});
test("paying all vendor balances uses full outstanding, not only overdue", () => {
  const a = ask("What happens to cash if we pay all vendors this week?");
  assert.equal(a.metrics[0].value, ref.outstanding);
  assert.equal(a.metrics[1].value, ref.afterAllPayments);
});
test("due today is not overdue, including partial payments", () => {
  const a = ask("Which vendors are overdue?");
  const refs = new Set(
    a.refs.filter((r) => r.sheet === "Purchase invoices").map((r) => r.row),
  );
  assert.ok(d.invoices.some((i) => i.balance > 0 && i.due === d.asOf));
  for (const i of d.invoices.filter((i) => i.due === d.asOf))
    assert.equal(refs.has(i.ref.row), false);
  assert.ok(d.invoices.some((i) => i.paid > 0 && i.balance > 0));
  assert.equal(a.metrics[0].value, 186008270);
});
test("best outlet last month is November net sales; catering is not double-counted", () => {
  const a = ask("Which outlet did best last month?");
  assert.equal(a.rows[0].name, "Koramangala");
  assert.equal(a.rows[0].net, 240131900);
  assert.equal(a.metrics[0].value, 1458835100);
  assert.equal(a.period, "November 2026");
});
test("follow-ups preserve the selected month and outlet, then change the aggregator", () => {
  const first = ask("Zomato payouts in October for Whitefield");
  const next = ask("What about Swiggy?", first.plan);
  assert.equal(next.plan.month, "2026-10");
  assert.equal(next.plan.outlet, "Whitefield");
  assert.equal(next.plan.aggregator, "Swiggy");
  assert.equal(next.rows.length, 1);
  const previous = ask("And the previous month?", next.plan);
  assert.equal(previous.plan.month, "2026-09");
  assert.equal(previous.plan.outlet, "Whitefield");
});
test("vendor cash follow-up remembers overdue scope", () => {
  const first = ask("Which vendors are overdue?");
  const next = ask(
    "What happens to cash if we pay them all this week?",
    first.plan,
  );
  assert.equal(next.metrics[0].value, ref.overdue);
  assert.equal(next.metrics[1].value, ref.afterOverduePayment);
});
test("source references are unique, exist and produce exact requested scope", () => {
  const a = ask("Zomato payouts in October for Whitefield");
  assert.equal(
    a.refs.length,
    new Set(a.refs.map((r) => `${r.sheet}:${r.row}`)).size,
  );
  for (const r of a.refs)
    assert.ok(d.sheets[r.sheet].some((row) => row.row === r.row));
  for (const r of a.refs.filter((r) => r.sheet === "Aggregator payouts")) {
    const p = d.payouts.find((p) => p.ref.row === r.row)!;
    assert.equal(p.aggregator, "Zomato");
    assert.equal(p.outlet, "Whitefield");
    assert.match(p.date, /^2026-10/);
  }
  assert.ok(a.sources.some((s) => s.sheet === "Bank statement"));
});
test("all received payouts have one exact UTR bank match despite different bank reference fields", () => {
  for (const p of d.payouts.filter((p) => p.received > 0)) {
    const rows = bankMatches(d.bank, p.utr);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].credit, p.received);
    assert.equal(rows[0].date, p.date);
  }
});
test("mixed date encodings resolve to one date without locale guessing", () => {
  for (const value of ["01-09-2026", "01/09/26", "01 Sep 2026", "2026-09-01"])
    assert.equal(date(value), "2026-09-01");
  assert.equal(date(46266), "2026-09-01");
  assert.throws(() => date("September sometime"));
});
test("out-of-period data and profit claims are declined instead of fabricated", () => {
  for (const q of [
    "What are sales in December 2026?",
    "Which outlet is most profitable?",
    "What were sales yesterday?",
  ]) {
    const a = ask(q);
    assert.equal(a.metrics.length, 0);
    assert.equal(a.rows.length, 0);
    assert.ok(a.plan.unsupported);
  }
});
test("catering receivables and bank closing match independent controls", () => {
  const a = ask("Catering receivables for all three months");
  assert.equal(a.metrics[2].value, ref.cateringOutstanding);
  assert.equal(ask("Show bank balance").metrics[0].value, ref.bankClosing);
});
test("PDF is a real document generated from the answer", async () => {
  const a = ask("Which outlet did best last month?");
  const pdf = await answerPdf(a);
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.ok(pdf.length > 2000);
});
test("vendor ID drill-down matches individual invoice balances", () => {
  const a = ask("Which invoices do we owe vendor V034?");
  assert.equal(a.plan.vendorId, "V034");
  assert.equal(a.metrics[0].value, ref.vendors.V034.balance);
  assert.equal(
    a.rows.reduce((n, r) => n + Number(r.balance), 0),
    ref.vendors.V034.balance,
  );
  assert.ok(a.rows.every((r) => r.invoice));
});
test("unknown questions do not repeat the previous financial answer", () => {
  const a = ask("Which outlet did best last month?");
  const next = ask("What is the weather tomorrow?", a.plan);
  assert.equal(next.kind, "help");
  assert.equal(next.metrics.length, 0);
});
