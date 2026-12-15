import assert from "node:assert/strict";
const base = process.env.TEST_URL || "http://localhost:3000";
const key = process.env.TEST_ACCESS_KEY || "";
const headers = { "Content-Type": "application/json", "X-Access-Key": key };
const receiptHeaders = {};
const get = (p) =>
  fetch(base + p, {
    headers: {
      ...headers,
      ...(p.startsWith("/api/answers/") ? receiptHeaders : {}),
    },
  });
assert.equal((await get("/api/health")).status, 200);
const meta = await (await get("/api/meta")).json();
assert.equal(meta.counts.sales, 2946);
assert.equal(meta.checks.filter((c) => c.passed).length, 36);
assert.equal(JSON.stringify(meta).includes("AIza"), false);
assert.equal(JSON.stringify(meta).includes("sk-or-v1"), false);
for (const message of ["", "x".repeat(2001)])
  assert.equal(
    (
      await fetch(base + "/api/chat", {
        method: "POST",
        headers,
        body: JSON.stringify({ message }),
      })
    ).status,
    400,
  );
assert.equal((await get("/api/answers/not-an-answer/pdf")).status, 404);
assert.equal((await get("/api/sources/not-a-sheet")).status, 404);
assert.equal((await get("/api/not-an-api")).status, 404);
const source = await (
  await get("/api/sources/Purchase%20invoices?offset=50")
).json();
assert.equal(source.total, 150);
assert.equal(source.rows.length, 50);
assert.equal(source.rows[0].row, 52);
const r = await fetch(base + "/api/chat", {
  method: "POST",
  headers,
  body: JSON.stringify({
    message:
      "Compare Zomato payouts to sales for each outlet in October. Which gap is biggest?",
  }),
});
assert.equal(r.status, 200);
const { answer, conversationId } = await r.json();
receiptHeaders["X-Answer-Receipt"] = answer.receipt;
assert.equal(answer.metrics[0].value, 230006665);
assert.match(answer.summary, /Whitefield/);
const pdf = await get(`/api/answers/${answer.id}/pdf`);
assert.equal(pdf.status, 200);
assert.equal(
  Buffer.from(await pdf.arrayBuffer())
    .subarray(0, 5)
    .toString(),
  "%PDF-",
);
const evidence = await (await get(`/api/answers/${answer.id}/evidence`)).json();
assert.equal(evidence.hash, meta.hash);
assert.ok(evidence.sources.some((s) => s.sheet === "Bank statement"));
const csv = await get(`/api/answers/${answer.id}/csv`);
assert.equal(csv.status, 200);
assert.match(await csv.text(), /Excel row/);
const wb = await get("/api/workbook");
assert.equal(wb.status, 200);
assert.equal(
  Buffer.from(await wb.arrayBuffer())
    .subarray(0, 2)
    .toString(),
  "PK",
);
const badAudio = new FormData();
badAudio.set(
  "audio",
  new Blob(["not audio"], { type: "text/plain" }),
  "test.txt",
);
assert.equal(
  (
    await fetch(base + "/api/transcribe", {
      method: "POST",
      headers: { "X-Access-Key": key },
      body: badAudio,
    })
  ).status,
  400,
);
assert.equal(
  (
    await fetch(base + `/api/conversations/${conversationId}`, {
      method: "DELETE",
      headers,
    })
  ).status,
  200,
);
assert.equal(
  (await (await get(`/api/conversations/${conversationId}`)).json()).length,
  0,
);
console.log(
  "PASS: API health, source integrity, validation errors, missing resources, pagination, fresh question, PDF, CSV, workbook download, invalid audio, conversation lifecycle, and no credentials in metadata.",
);
