import type { AnalysisPlan } from "./query-schema.ts";
import type { Data, Plan } from "./types.ts";
import { mentionedMonths } from "./periods.ts";
export function followUpDraft(
  question: string,
  d: Data,
  previous?: Plan,
): AnalysisPlan | undefined {
  if (
    !previous?.analysis ||
    !/^(and|what about|how about|same for)\b/i.test(question)
  )
    return;
  const remainder = question
    .toLowerCase()
    .replace(
      /\b(and|what|about|how|same|for|in|the|please|excluding|except|catering|previous|month|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec|20\d{2})\b/g,
      "",
    )
    .replace(/[\s,?.!]/g, "");
  if (remainder) return;
  const ms = mentionedMonths(question, d);
  if (ms.length > 1 || (!ms.length && !/previous month/.test(question))) return;
  const plan = structuredClone(previous.analysis);
  if (plan.queries.some((q) => q.comparison)) return;
  let target = ms[0];
  for (const q of plan.queries) {
    const lo = q.filters.find(
      (f) =>
        f.op === "gte" &&
        typeof f.value === "string" &&
        /^\d{4}-\d{2}-01$/.test(f.value),
    );
    if (!lo) return;
    const hi = q.filters.find(
      (f) =>
        f.field === lo.field && f.op === "lt" && typeof f.value === "string",
    );
    if (!hi) return;
    const start = new Date(String(lo.value) + "T00:00:00Z"),
      next = new Date(start);
    next.setUTCMonth(next.getUTCMonth() + 1);
    if (next.toISOString().slice(0, 10) !== hi.value) return;
    if (!target) {
      start.setUTCMonth(start.getUTCMonth() - 1);
      target = start.toISOString().slice(0, 7);
    }
    lo.value = target + "-01";
    const end = new Date(target + "-01T00:00:00Z");
    end.setUTCMonth(end.getUTCMonth() + 1);
    hi.value = end.toISOString().slice(0, 10);
    if (
      /excluding catering|except catering/i.test(question) &&
      !q.filters.some(
        (f) => f.field === "Channel" && f.op === "ne" && f.value === "Catering",
      )
    )
      q.filters.push({ field: "Channel", op: "ne", value: "Catering" });
    q.title = q.title.replace(/\d{4}-\d{2}/g, target);
  }
  plan.title = `${previous.analysis.title} · ${target}`;
  plan.notes = [
    `Follow-up keeps the previous grouping and measures. Selected period: ${target}.${/excluding catering|except catering/i.test(question) ? " Catering excluded." : ""}`,
  ];
  return plan;
}
