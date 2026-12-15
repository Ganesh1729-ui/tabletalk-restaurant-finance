import type { Data } from "./types.ts";
import { date } from "./data.ts";
const names = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
export function mentionedMonths(question: string, d: Data): string[] {
  const q = question.toLowerCase(),
    years = [...new Set(q.match(/\b20\d{2}\b/g) || [])];
  const recorded = new Set<string>();
  for (const rows of Object.values(d.sheets))
    for (const r of rows)
      for (const [field, value] of Object.entries(r.values))
        if (/date/i.test(field) && !/due/i.test(field) && value) {
          try {
            recorded.add(date(value).slice(0, 7));
          } catch {
            /* Invalid dates are flagged by the importer. */
          }
        }
  const result = [
    ...q.matchAll(
      /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)\b/g,
    ),
  ].map((m) => {
    const month = names.findIndex((n) => n.startsWith(m[1])) + 1,
      mm = String(month).padStart(2, "0");
    const after = q
      .slice(m.index! + m[0].length)
      .match(/^\s*,?\s*(20\d{2})\b/)?.[1];
    const before = q.slice(0, m.index).match(/\b(20\d{2})\s*$/)?.[1];
    const candidates = [...recorded]
      .filter((s) => s.endsWith("-" + mm) && s <= d.asOf.slice(0, 7))
      .sort();
    const year =
      after ||
      before ||
      (years.length === 1 ? years[0] : candidates.at(-1)?.slice(0, 4)) ||
      d.asOf.slice(0, 4);
    return year + "-" + mm;
  });
  if (!result.length && /last month|latest month/.test(q))
    return [d.asOf.slice(0, 7)];
  return [...new Set(result)];
}
