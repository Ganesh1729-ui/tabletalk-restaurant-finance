import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, test } from "node:test";
import { answerQuestion } from "../server/conversation.ts";
import { loadData } from "../server/data.ts";
import { restoreAnswer, signAnswer } from "../server/receipts.ts";
import type { ChatTurn } from "../server/types.ts";
import { readUpload } from "../server/workbook.ts";

const data = await loadData();
const sample = async (name: string) =>
  readUpload(await readFile("public/samples/" + name), name);
const reference = JSON.parse(
  await readFile("tests/fixtures/workbook-reference.json", "utf8"),
);
const originalFetch = globalThis.fetch;
const originalEnv = process.env;
const calls: string[] = [];
let response: unknown;
beforeEach(() => {
  calls.length = 0;
  response = { answer: "A fresh reply from the configured provider." };
  process.env = {
    ...originalEnv,
    AI_PROVIDER: "groq",
    GROQ_API_KEY: "test-placeholder",
    GROQ_MODEL: "test-model",
    AI_DAILY_REQUEST_LIMIT: "100",
  };
  globalThis.fetch = async (_, init) => {
    const { messages } = JSON.parse(String(init?.body));
    calls.push(messages[1].content);
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify(
              Array.isArray(response) ? response.shift() : response,
            ),
          },
        },
      ],
    });
  };
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  process.env = originalEnv;
});

test("small talk, advice, definitions and unrelated questions get genuine provider output in one call", async () => {
  const previous = await answerQuestion("October sales", data);
  for (const q of [
    "hi",
    "how are u",
    "tell about the finance",
    "Give me an overview of finance.",
    "how to increase customer",
    "What about my career?",
    "What is gross profit?",
    "Explain net sales in simple terms",
    "How can I grow my sales?",
    "Give me the top 5 tips for increasing sales",
    "Why is the sky blue?",
    "What is the best laptop for a student?",
    "नमस्ते, कैसे हो?",
  ]) {
    calls.length = 0;
    response = { answer: "Response to " + q };
    const a = await answerQuestion(
      q,
      data,
      previous.plan,
      [previous],
      "Whitefield",
    );
    assert.equal(a.kind, "chat", q);
    assert.equal(a.summary, "Response to " + q, q);
    assert.deepEqual(a.ai, { provider: "groq", model: "test-model" });
    assert.deepEqual([a.metrics, a.refs, a.sources], [[], [], []]);
    assert.equal(calls.length, 1, q);
    const body = JSON.parse(calls[0]);
    assert.equal(body.question, q);
    assert.equal(body.snapshot, undefined);
    assert.deepEqual(body.recent, []);
    assert.ok(!calls[0].includes(data.filename));
  }
});

test("general follow-ups retain bounded chat history without trusting client-supplied workbook figures", async () => {
  const chat: ChatTurn = {
    kind: "chat",
    question: "How can I attract new guests?",
    summary: "Test a referral offer.",
  };
  const turns: ChatTurn[] = [
    { ...chat, summary: "expired message" },
    ...Array(4).fill(chat),
    {
      kind: "sales",
      question: "Sales in October",
      summary: "invented workbook claim",
    },
    chat,
  ];
  const a = await answerQuestion("Give me an example.", data, undefined, turns);
  assert.ok(a.ai);
  const recent = JSON.parse(calls[0]).recent;
  assert.equal(recent.length, 5);
  assert.equal(recent.at(-1).answer, chat.summary);
  assert.doesNotMatch(
    calls[0],
    /expired message|invented workbook claim|Sales in October/,
  );
  await answerQuestion("Who invented the telephone?", data, undefined, turns);
  assert.deepEqual(JSON.parse(calls[1]).recent, []);
});

test("the model can request context for a multilingual follow-up without replaying a finance report", async () => {
  response = [
    { action: "context" },
    { answer: "उदाहरण के लिए, अपने नियमित ग्राहकों को रेफरल ऑफ़र दें।" },
  ];
  const a = await answerQuestion("उदाहरण दो", data, undefined, [
    {
      kind: "chat",
      question: "How do I get more customers?",
      summary: "Try a referral offer.",
    },
  ]);
  assert.equal(calls.length, 2);
  assert.deepEqual(JSON.parse(calls[0]).recent, []);
  assert.equal(JSON.parse(calls[1]).recent[0].answer, "Try a referral offer.");
  assert.match(a.summary, /रेफरल/);
});

test("personal finances use source-backed metrics and separate model commentary", async () => {
  response = {
    answer:
      "Check overdue invoices against available cash before making a payment plan.",
  };
  const a = await answerQuestion("tell me about my finance", data);
  assert.equal(a.kind, "overview");
  assert.equal(
    a.metrics.find((m) => m.label === "Overdue")?.value,
    reference.overdue,
  );
  assert.equal(
    a.metrics.find((m) => m.label === "Latest bank cash")?.value,
    reference.bankClosing,
  );
  assert.match(a.commentary!, /Check overdue/);
  assert.ok(a.ai);
  assert.ok(a.refs.length);
  assert.equal(calls.length, 1);
  const snapshot = JSON.parse(calls[0]).snapshot;
  assert.equal(snapshot.overdueSupplierBillsOwed, true);
  assert.equal(snapshot.recordedBankCashCoversUnpaidBills, true);
  assert.equal(snapshot.deliveryPlatformPayoutGap, true);
  assert.equal(snapshot.incomplete, false);
  assert.doesNotMatch(calls[0], /\d|₹|Whitefield/);
  assert.ok(!calls[0].includes(data.filename));
  assert.ok(!calls[0].includes(data.invoices[0].name));
  assert.ok(!calls[0].includes(data.bank[0].narration));
  const restored = restoreAnswer(signAnswer(a, data), data);
  assert.deepEqual(restored.metrics, a.metrics);
  assert.equal(restored.summary, a.summary);
  assert.equal(calls.length, 1);
  await answerQuestion("What do you suggest I do first?", data, a.plan, [a]);
  assert.deepEqual(JSON.parse(calls[1]).snapshot, snapshot);
});

test("a single message can combine greetings, advice, and a personal finance request", async () => {
  const q =
    "hi, how are u, tell about the finance, how to increase customer. tell me about my finance";
  const a = await answerQuestion(q, data);
  assert.equal(a.kind, "overview");
  assert.ok(a.commentary);
  assert.equal(calls.length, 1);
  assert.equal(JSON.parse(calls[0]).question, q);
  assert.ok(a.metrics.length);
});

test("a model may route a broad review to the calculator without supplying any numbers", async () => {
  response = [
    { action: "overview" },
    { answer: "Reconcile the overdue invoices with your suppliers." },
  ];
  const a = await answerQuestion("हमारे पैसों का हाल कैसा है?", data);
  assert.equal(a.kind, "overview");
  assert.equal(
    a.metrics.find((m) => m.label === "Overdue")?.value,
    reference.overdue,
  );
  assert.ok(a.commentary);
  assert.equal(calls.length, 2);
});

test("personal reviews recalculate the selected workbook and preserve unavailable data", async () => {
  const a = await answerQuestion(
    "How are my finances?",
    await sample("restaurant-finance-sample.xlsx"),
  );
  const b = await answerQuestion(
    "Tell me about our finances",
    await sample("restaurant-finance-changed.xlsx"),
  );
  assert.equal(a.metrics[0].value, 150000000);
  assert.equal(b.metrics[0].value, 180000000);
  assert.notEqual(a.sourceHash, b.sourceHash);
  const c = await answerQuestion(
    "Review my financial health for January 2027",
    await sample("restaurant-year-end-sample.xlsx"),
  );
  assert.equal(c.kind, "overview");
  assert.equal(c.plan.month, "2027-01");
  assert.ok(c.metrics.some((m) => m.label === "Known vendor outstanding"));
  assert.ok(JSON.parse(calls[2]).snapshot.incomplete);
});

test("ordinary financial questions and month follow-ups retain local calculations", async () => {
  const a = await answerQuestion(
    "How much did Zomato pay us in October, and does it match our sales?",
    data,
  );
  assert.equal(a.metrics[0].value, 230006665);
  const b = await answerQuestion("What about Swiggy?", data, a.plan, [a]);
  assert.equal(b.plan.month, "2026-10");
  assert.equal(b.plan.aggregator, "Swiggy");
  const c = await answerQuestion("And the previous month?", data, b.plan, [b]);
  assert.equal(c.plan.month, "2026-09");
  const d = await answerQuestion(
    "Which vendors are overdue, and what happens to cash if we pay them all this week?",
    data,
  );
  assert.equal(d.metrics[1].value, reference.afterOverduePayment);
  const e = await answerQuestion("Which outlet is most profitable?", data);
  assert.ok(e.plan.unsupported);
  const f = await answerQuestion("Which outlet did best last month?", data);
  assert.equal(f.rows[0].name, "Koramangala");
  const g = await answerQuestion("Tell me about my finances this month", data);
  assert.ok(g.plan.unsupported);
  assert.equal(calls.length, 0);
});

test("a mixed question gets both calculated facts and advice, with grounded follow-up interpretation", async () => {
  response = {
    answer: "1. Review the sales mix.\n2. Test a returning guest offer.",
  };
  const a = await answerQuestion(
    "Show my October sales and how can I increase customer visits?",
    data,
  );
  assert.equal(a.kind, "sales");
  assert.equal(a.metrics[0].value, reference.sales["2026-10"].total);
  assert.match(a.commentary!, /^- Review the sales mix/);
  const b = await answerQuestion("What does that mean?", data, a.plan, [a]);
  assert.equal(b.kind, "chat");
  assert.deepEqual(
    JSON.parse(calls[0]).snapshot,
    JSON.parse(calls[1]).snapshot,
  );
});

test("outlet filter scopes sales, payouts and bills without inventing an outlet bank balance", async () => {
  const a = await answerQuestion(
    "tell me about my finances",
    data,
    undefined,
    [],
    "Whitefield",
  );
  assert.equal(a.plan.outlet, "Whitefield");
  assert.equal(
    a.metrics[0].value,
    data.sales
      .filter((s) => s.outlet === "Whitefield")
      .reduce((s, x) => s + x.net, 0),
  );
  assert.equal(
    a.metrics[1].value,
    data.invoices
      .filter((i) => i.location === "Whitefield" && i.balance > 0)
      .reduce((s, x) => s + x.balance, 0),
  );
  assert.equal(
    a.refs.filter((r) => r.sheet === "Aggregator payouts").length,
    data.payouts.filter((p) => p.outlet === "Whitefield" && p.date <= data.asOf)
      .length,
  );
  assert.ok(!a.refs.some((r) => r.sheet === "Bank statement"));
  const b = await answerQuestion(
    "Show sales for October",
    data,
    undefined,
    [],
    "Whitefield",
  );
  assert.equal(b.rows.length, 1);
  assert.equal(b.rows[0].name, "Whitefield");
  const c = await answerQuestion(
    "Show bank balance",
    data,
    undefined,
    [],
    "Whitefield",
  );
  assert.equal(c.plan.outlet, undefined);
  assert.match(c.notes[0], /whole business/);
});

test("invalid or unavailable model answers never impersonate a model or change calculated results", async () => {
  response = { answer: " " };
  const a = await answerQuestion("hi", data);
  assert.equal(a.ai, undefined);
  assert.match(a.summary, /try again/i);
  response = { answer: "You have ₹999,999 in the bank." };
  const b = await answerQuestion("Tell me about my finances", data);
  assert.equal(b.ai, undefined);
  assert.equal(b.commentary, undefined);
  assert.doesNotMatch(b.summary, /999,999/);
  process.env.AI_PROVIDER = "local";
  const c = await answerQuestion("How are you?", data);
  assert.equal(c.ai, undefined);
  assert.match(c.summary, /chat is off/i);
  const d = await answerQuestion("Tell me about my finances", data);
  assert.equal(d.kind, "overview");
  assert.ok(d.metrics.length);
  assert.equal(d.ai, undefined);
  assert.equal(calls.length, 2);
});

test("chat replies preserve optional followUps and delegated workbook explanations include AI commentary", async () => {
  response = {
    answer: "Focus on repeat visits and higher average order value.",
    followUps: ["Compare my sales by channel", "Suggest a weekday lunch combo"],
  };
  const a = await answerQuestion("How can I grow restaurant revenue?", data);
  assert.equal(a.kind, "chat");
  assert.deepEqual(a.followUps, [
    "Compare my sales by channel",
    "Suggest a weekday lunch combo",
  ]);
  response = {
    answer: "Net sales were positive, with a drop compared to the previous month.",
  };
  const b = await answerQuestion("Why did Koramangala sales change in November?", data);
  assert.equal(b.kind, "sales");
  assert.equal(b.plan.outlet, "Koramangala");
  assert.equal(b.plan.month, "2026-11");
  assert.ok(b.metrics.length > 0);
  assert.match(b.commentary!, /previous month/);
  assert.equal(calls.length, 2);
});
