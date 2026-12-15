import { analysisSchema, type AnalysisPlan } from "./query-schema.ts";
import { describeTables } from "./workbook.ts";
import type { Data, Plan } from "./types.ts";
// Common operators have a local parser so free-tier outages do not stop basic
// workbook analysis. Unrecognized combinations go to the validated AI planner.
export function queryDraft(
  question: string,
  d: Data,
  previous?: Plan,
): AnalysisPlan | undefined {
  const q = question.toLowerCase();
  const tables = describeTables(d);
  const dates = [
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
  const months = [
    ...q.matchAll(
      /\b(january|february|march|april|may|june|july|august|september|october|november|december|sep|oct|nov)\b/g,
    ),
  ].map(
    (m) =>
      `${q.match(/\b20\d{2}\b/)?.[0] || d.asOf.slice(0, 4)}-${String(dates.findIndex((n) => n.startsWith(m[1])) + 1).padStart(2, "0")}`,
  );
  if (!months.length && /last month|latest month|november/.test(q))
    months.push(d.asOf.slice(0, 7));
  const range = (field: string, month: string) => {
    const next = new Date(month + "-01T00:00:00Z");
    next.setUTCMonth(next.getUTCMonth() + 1);
    return [
      { field, op: "gte", value: month + "-01" },
      { field, op: "lt", value: next.toISOString().slice(0, 10) },
    ];
  };
  const sum = (field: string, as: string, label: string) => ({
    field,
    as,
    label,
    op: "sum",
  });
  const finish = (title: string, queries: unknown[], notes: string[] = []) =>
    analysisSchema.parse({ title, queries, notes });
  const findField = (t: (typeof tables)[number], re: RegExp) =>
    Object.keys(t.columns).find((c) => re.test(c));
  const sales = tables.find(
    (t) => /sales/i.test(t.name) && findField(t, /^net sales$/i),
  );
  // Deliberately avoid interpreting a new standalone question as a previous query.
  const follow = /^(and|what about|how about|same)\b/.test(q);
  if (follow && previous?.analysis) return;
  if (
    sales &&
    /sales|revenue/.test(q) &&
    !/(profit|median|average|per order|day of|week|discount|cash|received|payout|swiggy.*zomato|zomato.*swiggy)/.test(
      q,
    ) &&
    months.length >= 1 &&
    months.length <= 2
  ) {
    const date = findField(sales, /^date$/i),
      outlet = findField(sales, /^outlet$/i),
      channel = findField(sales, /^channel$/i);
    if (!date || !outlet) return;
    const current =
        months.length === 2 ? months.slice().sort().at(-1)! : months[0],
      before = months.length === 2 ? months.slice().sort()[0] : undefined;
    const filters: any[] = range(date, current);
    if (/exclud|except/.test(q)) {
      if (!/catering/.test(q) || !channel) return;
      filters.push({ field: channel, op: "ne", value: "Catering" });
    }
    const names = (sales.categories[outlet] || []).filter((n) =>
      q.includes(String(n).toLowerCase()),
    );
    for (const o of d.outlets)
      if (
        q.includes(o.code.toLowerCase()) ||
        (o.name === "HSR Layout" && /\bhsr\b/.test(q))
      ) {
        if (!names.includes(o.name)) names.push(o.name);
      }
    if (names.length) filters.push({ field: outlet, op: "in", value: names });
    if (channel && !/exclud|except/.test(q)) {
      const channels = (sales.categories[channel] || []).filter((n) =>
        q.includes(String(n).toLowerCase()),
      );
      if (channels.length)
        filters.push({ field: channel, op: "in", value: channels });
    }
    if (
      /above|below|more than|less than|at least|greater|under|over\s+\d|order|tax|gst|gross|day|weekly/.test(
        q,
      )
    )
      return;
    return finish(
      `Net sales by outlet${before ? " · period comparison" : ""}`,
      [
        {
          title: `Net sales · ${current}`,
          sheet: sales.name,
          filters,
          groupBy: [
            /by channel|per channel/.test(q) && channel ? channel : outlet,
          ],
          aggregates: [sum("Net sales", "net_sales", "Net sales")],
          comparison: before
            ? { label: before, filters: range(date, before), fields: [date] }
            : undefined,
          sort: [
            {
              field: "net_sales",
              direction: /bottom|worst|lowest/.test(q) ? "asc" : "desc",
            },
          ],
          limit: Math.min(
            250,
            Number(q.match(/\b(?:top|bottom)\s+(\d+)/)?.[1] || 100),
          ),
        },
      ],
      [
        `Selected period: ${current}${before ? `; comparison: ${before}` : ""}. Net sales excludes tax.${/exclud.*catering|except.*catering/.test(q) ? " Catering excluded." : ""}`,
      ],
    );
  }
  const payouts = tables.find(
    (t) => findField(t, /^payout expected$/i) && findField(t, /^aggregator$/i),
  );
  if (
    payouts &&
    /zomato/.test(q) &&
    /swiggy/.test(q) &&
    /receipt|received|expected|missing|payout/.test(q) &&
    months.length === 1 &&
    !/outlet|bank|sales|commission|deduct|above|below|more than|less than|only|exclud|by day|weekly|status|pending|orders/.test(
      q,
    )
  ) {
    const dt = findField(payouts, /^payout date$/i)!;
    return finish(
      "Recorded aggregator settlements",
      [
        {
          title: "Expected and received · payout-date basis",
          sheet: payouts.name,
          filters: range(dt, months[0]),
          groupBy: ["Aggregator"],
          aggregates: [
            sum("Payout expected", "expected", "Expected"),
            {
              ...sum("Amount received", "received", "Recorded receipts"),
              missingAsZero: true,
            },
          ],
          calculations: [
            {
              as: "gap",
              label: "Expected less recorded receipts",
              op: "subtract",
              left: "expected",
              right: "received",
              unit: "money",
            },
          ],
          sort: [{ field: "gap", direction: "desc" }],
        },
      ],
      [
        "Grouped by scheduled payout date. Blank received amounts count as zero recorded receipts; this is not proof that no payment occurred.",
      ],
    );
  }
  const inv = tables.find(
    (t) => findField(t, /^balance due$/i) && findField(t, /^due date$/i),
  );
  if (
    inv &&
    /invoice|vendor|unpaid/.test(q) &&
    /\d+\s*days?\s*(overdue|late)/.test(q) &&
    !/(cash|bank|paid before|as of|between|average|median|below|less than|under|at least|at most|exactly|lakh|crore|thousand|\bor\b|\bfor\b|\bonly\b|\bfrom\b)/.test(
      q,
    ) &&
    !months.length
  ) {
    const days = Number(
      q.match(/(?:more than|over|above)\s+(\d+)\s*days?/)?.[1] ||
        q.match(/(\d+)\s*days?\s*overdue/)?.[1] ||
        0,
    );
    const threshold = [
      ...q.matchAll(
        /(?:above|greater than|more than)\s+(?:₹|rs\.?\s*)?([\d,]+(?:\.\d+)?)\s*(?:rupees|inr)?/g,
      ),
    ].find((m) => !/^days?/.test(q.slice(m.index! + m[0].length)));
    const amount = threshold ? Number(threshold[1].replaceAll(",", "")) : 0;
    const group = /categor/.test(q)
      ? findField(inv, /^category$/i)
      : findField(inv, /^vendor$|^vendor name/i);
    if (!group) return;
    return finish(
      "Overdue unpaid invoices",
      [
        {
          title: "Invoice balances meeting all filters",
          sheet: inv.name,
          derived: [
            {
              as: "overdue_days",
              label: "Days overdue",
              op: "days_between",
              left: "$asOf",
              right: "Due date",
              unit: "number",
            },
          ],
          filters: [
            { field: "Balance due", op: "gt", value: amount },
            {
              field: "overdue_days",
              op: /at least/.test(q) ? "gte" : "gt",
              value: days,
            },
          ],
          groupBy: [group],
          aggregates: [
            sum("Balance due", "outstanding", "Outstanding"),
            { as: "invoices", label: "Invoices", op: "count" },
          ],
          sort: [{ field: "outstanding", direction: "desc" }],
        },
      ],
      [
        `Overdue age is measured at ${d.asOf}. Amount threshold applies to each invoice’s unpaid balance, before grouping.`,
      ],
    );
  }
  const petty = tables.find(
    (t) => findField(t, /^bill available$/i) && findField(t, /^amount$/i),
  );
  if (
    petty &&
    /petty|no bill|without.*bill/.test(q) &&
    months.length === 1 &&
    !/average|above|below|cashier|paid to/.test(q)
  ) {
    const dt = findField(petty, /^date$/i)!,
      out = findField(petty, /^outlet$/i)!,
      filters: any[] = range(dt, months[0]);
    const names = (petty.categories[out] || []).filter((n) =>
      q.includes(String(n).toLowerCase()),
    );
    const expanded = new Set(names);
    for (const o of d.outlets)
      if (names.includes(o.name) || names.includes(o.code)) {
        expanded.add(o.name);
        expanded.add(o.code);
      }
    if (expanded.size)
      filters.push({ field: out, op: "in", value: [...expanded] });
    const noBillOnly =
      /no bill|without.*bill|unbilled|missing bill/.test(q) &&
      !/and.*(?:no bill|without.*bill|unbilled|missing bill)/.test(q);
    if (noBillOnly)
      filters.push({ field: "Bill available", op: "eq", value: "No" });
    const query = {
      sheet: petty.name,
      filters,
      aggregates: [sum("Amount", "spend", "Petty cash spend")],
    };
    return finish(
      "Petty cash and missing bills",
      noBillOnly
        ? [{ ...query, title: "Spend with no bill" }]
        : [
            { ...query, title: "Total petty cash spend" },
            {
              ...query,
              title: "Spend with no bill",
              filters: [
                ...filters,
                { field: "Bill available", op: "eq", value: "No" },
              ],
            },
          ],
      ["Outlet names and matching outlet codes are included together."],
    );
  }
  return;
}
