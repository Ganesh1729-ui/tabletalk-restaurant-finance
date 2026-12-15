import type { AnalysisPlan } from "./query-schema.ts";
import type { Data, Plan } from "./types.ts";
const normalized = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
export const mentionsValue = (q: string, v: string) =>
  (
    " " +
    q
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim() +
    " "
  ).includes(
    " " +
      v
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim() +
      " ",
  );
export const isFollowUp = (q: string) =>
  /^(and\b|what about\b|how about\b|same\b|break\b|show (?:me )?(?:only|those|these|the same)\b|include\b|exclude\b|now\b)|\b(those|these|them|that period|previous answer)\b/i.test(
    q.trim(),
  );
/** Reject a common semantic error even when the generated JSON is valid. */
export function validateRequestScope(
  question: string,
  analysis: AnalysisPlan,
  d: Data,
  previous?: Plan,
) {
  const q = normalized(question),
    context = isFollowUp(question) ? previous?.analysis : undefined;
  for (const query of analysis.queries)
    if (
      /bank/i.test(query.sheet) &&
      query.aggregates.some((a) => a.field === "Balance" && a.op === "sum") &&
      !/sum.*running balance/i.test(question)
    )
      throw new Error(
        "Do not sum bank running balances. Select the latest Balance sorted by transaction date descending and $row descending, limit 1.",
      );
  const asksAov =
    /average order value|average ticket|\baov\b/i.test(question) ||
    (!!context?.queries.some((x) =>
      x.calculations.some(
        (c) => c.op === "divide" && /order|aov|ticket/i.test(c.label),
      ),
    ) &&
      !/only|instead/i.test(question));
  if (
    asksAov &&
    !analysis.queries.some((x) =>
      x.calculations.some(
        (c) =>
          c.op === "divide" &&
          x.aggregates.some(
            (a) =>
              a.as === c.left &&
              a.op === "sum" &&
              /sales|revenue|billed/i.test(a.field || ""),
          ) &&
          x.aggregates.some(
            (a) =>
              a.as === c.right &&
              a.op === "sum" &&
              /orders|transactions|covers/i.test(a.field || ""),
          ),
      ),
    )
  )
    throw new Error(
      "The requested average order value is missing or incorrectly averaged. Include sum of sales, sum of orders, and a divide calculation sales/orders.",
    );
  if (
    context &&
    !/by\b|per\b|break|overall|total|instead|only|detail|oldest|newest/i.test(
      question,
    )
  ) {
    const signatures = (query: AnalysisPlan["queries"][number]) =>
      query.groupBy
        .map((field) => {
          const t = query.transforms.find((t) => t.as === field);
          return query.sheet + ":" + (t ? t.op + "(" + t.field + ")" : field);
        })
        .sort();
    const expected = signatures(context.queries[0]);
    if (
      expected.length &&
      !analysis.queries.some((query) =>
        expected.every((s) => signatures(query).includes(s)),
      )
    )
      throw new Error(
        "This follow-up changed the previous grouping without being asked. Preserve the previous grouping and measures while changing only the requested period/scope.",
      );
  }
  for (const query of analysis.queries)
    for (const filter of query.filters) {
      if (
        !/^(outlet|outlet code|channel|aggregator|bill to|billed by outlet)$/i.test(
          filter.field,
        ) ||
        !["eq", "in", "ne", "not_in"].includes(filter.op)
      )
        continue;
      for (const value of Array.isArray(filter.value)
        ? filter.value
        : [filter.value]) {
        if (typeof value !== "string") continue;
        const inherited = context?.queries.some((x) =>
          x.filters.some(
            (f) =>
              f.field === filter.field &&
              f.op === filter.op &&
              (Array.isArray(f.value) ? f.value : [f.value]).includes(value),
          ),
        );
        const alias = d.outlets.some(
          (o) =>
            (value === o.name || value === o.code) &&
            (q.includes(normalized(o.name)) ||
              q.includes(normalized(o.code)) ||
              (o.name === "HSR Layout" && /\bhsr\b/i.test(question))),
        );
        if (
          !q.includes(normalized(value)) &&
          !alias &&
          !inherited &&
          !(
            filter.field === "Aggregator" &&
            /both aggregators|all aggregators/i.test(question)
          )
        )
          throw new Error(
            `Unrequested scope: ${filter.field} ${filter.op} ${value}. Do not add a categorical filter unless requested.`,
          );
        if (
          ["ne", "not_in"].includes(filter.op) &&
          ((!inherited &&
            !/exclud|except|without|\bnot\b|\bnon[ -]/i.test(question)) ||
            new RegExp(
              "include\\s+" + value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
              "i",
            ).test(question))
        )
          throw new Error(
            `Unrequested exclusion of ${value}. Preserve it unless the user explicitly excludes it.`,
          );
      }
    }
}
