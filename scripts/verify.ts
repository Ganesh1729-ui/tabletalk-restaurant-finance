import fs from "node:fs/promises";
import { loadData } from "../server/data.ts";
import { calculate } from "../server/finance.ts";
import { localPlan } from "../server/planner.ts";
const d = await loadData();
const questions = [
  "How much did Zomato pay us in October, and does it match our sales?",
  "Which vendors haven’t we paid, and how much do we owe them?",
  "Which outlet did best last month?",
  "Compare Zomato payouts to sales for each outlet in October. Which gap is biggest?",
  "Which vendors are overdue, and what happens to cash if we pay them all this week?",
];
const answers = questions.map((q) => {
  const a = calculate(q, localPlan(q, d), d);
  return {
    question: q,
    summary: a.summary,
    metrics: a.metrics,
    notes: a.notes,
    sources: a.sources,
  };
});
await fs.mkdir("docs", { recursive: true });
await fs.writeFile(
  "docs/verification.json",
  JSON.stringify(
    { source: d.filename, sha256: d.hash, checks: d.checks, answers },
    null,
    2,
  ),
);
for (const c of d.checks)
  console.log(`${c.passed ? "PASS" : "FAIL"} ${c.label}`);
for (const a of answers) console.log(`\n${a.question}\n${a.summary}`);
if (d.checks.some((c) => !c.passed)) process.exitCode = 1;
