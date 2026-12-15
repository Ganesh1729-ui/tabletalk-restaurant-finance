import { test } from "node:test";
import assert from "node:assert/strict";
import { loadData } from "../server/data.ts";
import { calculate } from "../server/finance.ts";
import { localPlan } from "../server/planner.ts";
import { signAnswer, restoreAnswer } from "../server/receipts.ts";
const d = await loadData();
test("a signed receipt rebuilds the exact answer without a database", () => {
  const q = "How much did Zomato pay us in October?";
  const a = calculate(q, localPlan(q, d), d);
  const token = signAnswer(a, d);
  const restored = restoreAnswer(token, d);
  assert.equal(restored.id, a.id);
  assert.equal(restored.createdAt, a.createdAt);
  assert.deepEqual(restored.metrics, a.metrics);
  assert.deepEqual(restored.rows, a.rows);
  assert.deepEqual(restored.refs, a.refs);
  assert.ok(token.length < 8000);
});
test("receipt tampering and source replacement are rejected", () => {
  const q = "Which vendors are overdue?";
  const a = calculate(q, localPlan(q, d), d);
  const token = signAnswer(a, d);
  const [payload, signature] = token.split(".");
  const fake = JSON.parse(Buffer.from(payload, "base64url").toString());
  fake.plan.overdue = false;
  assert.throws(
    () =>
      restoreAnswer(
        Buffer.from(JSON.stringify(fake)).toString("base64url") +
          "." +
          signature,
        d,
      ),
    /verified/,
  );
  assert.throws(
    () => restoreAnswer(token, { ...d, hash: "changed" }),
    /workbook has changed/,
  );
});
test("cash-buffer planner respects the buffer and uses real overdue bills", () => {
  const q = "Plan overdue vendor payments but keep ₹180 lakh in bank";
  const p = localPlan(q, d);
  assert.equal(p.reserve, 1800000000);
  const a = calculate(q, p, d);
  const paid = a.rows.reduce((n, r) => n + Number(r.amount), 0);
  assert.equal(a.metrics[1].value, paid);
  assert.equal(a.metrics[2].value, d.bank.at(-1)!.balance - paid);
  assert.ok(a.metrics[2].value >= p.reserve!);
  assert.ok(paid > 0);
  for (const row of a.rows) {
    const i = d.invoices.find(
      (i) => i.id === row.invoice && i.name === row.vendor,
    )!;
    assert.ok(i);
    assert.ok(i.due < d.asOf);
    assert.equal(row.amount, i.balance);
  }
  assert.ok(!a.notes.some((n) => n.startsWith("Scenario:")));
});
test("a zero cash buffer can clear all overdue balances; an impossible buffer sends no payment", () => {
  const q = "Plan overdue vendor payments but keep ₹0 in bank";
  const a = calculate(q, localPlan(q, d), d);
  assert.equal(a.metrics[1].value, 186008270);
  const impossible = "Plan overdue vendor payments but keep ₹3 crore in bank";
  const b = calculate(impossible, localPlan(impossible, d), d);
  assert.equal(b.rows.length, 0);
  assert.equal(b.metrics[1].value, 0);
  assert.equal(b.metrics[2].value, 1916503195);
});
