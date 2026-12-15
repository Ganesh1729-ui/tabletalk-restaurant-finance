import { analysisSchema, type AnalysisPlan } from "./query-schema.ts";
import { mentionsValue } from "./query-scope.ts";
import { followUpDraft } from "./follow-up.ts";
import { mentionedMonths } from "./periods.ts";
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
  const inherited = followUpDraft(question, d, previous);
  if (inherited) return inherited;
  if (
    /\bafter\s+(?!pay)|\bbefore\b|\buntil\b|\bsince\b|\bquarter\b|financial year|\d+(?:st|nd|rd|th)\b/.test(
      q,
    )
  )
    return;
  if (
    /\bbetween\b/.test(q) &&
    !/changed|compare|comparison|growth|difference/.test(q)
  )
    return;
  const tables = describeTables(d);
  const months = mentionedMonths(question, d);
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
  const finish = (
    title: string,
    queries: unknown[],
    notes: string[] = [],
    combinations: unknown[] = [],
  ) => analysisSchema.parse({ title, queries, notes, combinations });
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
    months.length === 1 &&
    /average order value|average ticket|\baov\b/.test(q) &&
    !/above|below|at least|more than|less than|median|week/.test(q)
  ) {
    const dt = findField(sales, /^date$/i),
      out = findField(sales, /^outlet$/i),
      ch = findField(sales, /^channel$/i),
      orders = findField(sales, /^orders$/i);
    if (!dt || !out || !ch || !orders) return;
    const filters: any[] = range(dt, months[0]);
    const outs = (sales.categories[out] || []).filter((n) =>
      mentionsValue(q, String(n)),
    );
    if (outs.length) filters.push({ field: out, op: "in", value: outs });
    if (/exclud|except/.test(q)) {
      if (!/catering/.test(q)) return;
      filters.push({ field: ch, op: "ne", value: "Catering" });
    }
    const channels = (sales.categories[ch] || []).filter(
      (n) =>
        mentionsValue(q, String(n)) &&
        !(n === "Catering" && /exclud|except/.test(q)) &&
        !new RegExp("include\\s+" + String(n), "i").test(question),
    );
    if (channels.length) filters.push({ field: ch, op: "in", value: channels });
    const groups: string[] = [];
    if (/by outlet|per outlet|each outlet/.test(q) || outs.length > 1)
      groups.push(out);
    if (/by channel|per channel|each channel/.test(q)) groups.push(ch);
    return finish(
      "Sales, orders and average order value",
      [
        {
          title: `Average order value · ${months[0]}`,
          sheet: sales.name,
          filters,
          groupBy: groups,
          aggregates: [
            sum("Net sales", "sales", "Net sales"),
            sum(orders, "orders", "Orders"),
          ],
          calculations: [
            {
              as: "average_order_value",
              label: "Average order value",
              op: "divide",
              left: "sales",
              right: "orders",
              unit: "money",
            },
          ],
          sort: [
            {
              field: "average_order_value",
              direction: /lowest|smallest|ascending/.test(q) ? "asc" : "desc",
            },
          ],
        },
      ],
      [
        "Average order value = total net sales / total orders. Refunds remain in net sales unless explicitly excluded; a zero-order group has no average order value.",
      ],
    );
  }
  if (
    sales &&
    /sales|revenue/.test(q) &&
    !/(profit|median|average|per order|monthly|median|day of|week|discount|cash|received|payout|swiggy.*zomato|zomato.*swiggy)/.test(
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
        months.length === 2
          ? /versus|compared to|\bvs\b|\bagainst\b|compare.*\bwith\b/.test(q)
            ? months[0]
            : months.slice().sort().at(-1)!
          : months[0],
      before =
        months.length === 2 ? months.find((m) => m !== current) : undefined;
    const filters: any[] = range(date, current);
    if (/exclud|except/.test(q)) {
      if (!/catering/.test(q) || !channel) return;
      filters.push({ field: channel, op: "ne", value: "Catering" });
    }
    const names = (sales.categories[outlet] || []).filter((n) =>
      mentionsValue(q, String(n)),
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
        mentionsValue(q, String(n)),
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
              field:
                before && /rank.*growth|sort.*growth|growth.*first/.test(q)
                  ? "net_sales_growth"
                  : "net_sales",
              direction: /bottom|worst|lowest|least|ascending|smallest/.test(q)
                ? "asc"
                : "desc",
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
  const bank = tables.find(
    (t) =>
      /bank/i.test(t.name) &&
      findField(t, /^balance$/i) &&
      findField(t, /txn date|transaction date|^date$/i),
  );
  if (
    inv &&
    bank &&
    /overdue/.test(q) &&
    /cash|bank balance/.test(q) &&
    /pay|remain|after/.test(q) &&
    !/above|below|more than|less than|reserve|keep|buffer|outlet|next\s+\d|forecast/.test(
      q,
    )
  ) {
    const vendor = findField(inv, /^vendor$|^vendor name/i),
      dt = findField(bank, /txn date|transaction date|^date$/i)!;
    if (!vendor) return;
    const recalc =
      /invoice total\s*(?:minus|-)\s*amount paid|calculat.*outstanding|deriv.*balance/.test(
        q,
      );
    const derived = recalc
      ? [
          {
            as: "calculated_balance",
            label: "Calculated outstanding",
            op: "subtract",
            left: "Invoice total",
            right: "Amount paid",
            unit: "money",
          },
        ]
      : [];
    if (
      recalc &&
      (!("Invoice total" in inv.columns) || !("Amount paid" in inv.columns))
    )
      return;
    const balance = recalc ? "calculated_balance" : "Balance due";
    const filters: any[] = [
      { field: balance, op: "gt", value: 0 },
      { field: "Due date", op: "lt", value: d.asOf },
    ];
    const names = [
      ...new Set(d.sheets[inv.name].map((r) => r.values[vendor])),
    ].filter((n): n is string => typeof n === "string" && mentionsValue(q, n));
    if (names.length) filters.push({ field: vendor, op: "in", value: names });
    return finish(
      "Overdue vendors and bank cash after payment",
      [
        {
          title: "Overdue vendor balances",
          sheet: inv.name,
          derived,
          filters,
          groupBy: [vendor],
          aggregates: [sum(balance, "overdue_total", "Overdue balances")],
          sort: [{ field: "overdue_total", direction: "desc" }],
        },
        {
          title: "Latest recorded bank cash",
          sheet: bank.name,
          select: [dt, "Balance"],
          sort: [
            { field: dt, direction: "desc" },
            { field: "$row", direction: "desc" },
          ],
          limit: 1,
        },
      ],
      recalc
        ? [
            "Outstanding is calculated as Invoice total minus Amount paid, including the invoice with an unavailable recorded balance.",
          ]
        : [
            "Recorded Balance due is used. A missing balance prevents a complete cash-after-payment scenario.",
          ],
      [
        {
          label: "Bank cash after paying overdue",
          op: "subtract",
          left: { query: 1, field: "Balance" },
          right: { query: 0, field: "overdue_total" },
          unit: "money",
        },
      ],
    );
  }
  if (
    inv &&
    !months.length &&
    /unpaid|outstanding/.test(q) &&
    !/above|below|more than|less than|excluding|except|\bv\d{3}\b|for (?!each)|only|cash/.test(
      q,
    )
  ) {
    if (
      /oldest|earliest/.test(q) &&
      !/(and|to).*latest|first and last/.test(q)
    ) {
      const id =
          findField(inv, /^invoice id$|^vendor invoice no$|^invoice no$/i) ||
          "$row",
        vendor = findField(inv, /^vendor$|^vendor name/i) || "Vendor ID";
      return finish(
        "Oldest unpaid invoices",
        [
          {
            title: "Oldest unpaid invoices by due date",
            sheet: inv.name,
            derived: [
              {
                as: "days_overdue",
                label: "Days overdue",
                op: "days_between",
                left: "$asOf",
                right: "Due date",
                unit: "number",
              },
            ],
            filters: [{ field: "Balance due", op: "gt", value: 0 }],
            select: [id, vendor, "Due date", "Balance due", "days_overdue"],
            sort: [{ field: "Due date", direction: "asc" }],
            limit: Math.min(
              250,
              Number(q.match(/\b(\d+)\s+(?:oldest|earliest)/)?.[1] || 5),
            ),
          },
        ],
        [
          `Ageing uses ${d.asOf}. Negative days mean the invoice is not yet due. Balances include part-paid invoices.`,
        ],
      );
    }
    if (
      /categor/.test(q) &&
      /first|earliest/.test(q) &&
      /last|latest/.test(q) &&
      findField(inv, /^category$/i)
    )
      return finish("Unpaid invoices by category", [
        {
          title: "Due-date range and outstanding by category",
          sheet: inv.name,
          filters: [{ field: "Balance due", op: "gt", value: 0 }],
          groupBy: ["Category"],
          aggregates: [
            {
              as: "earliest_due",
              label: "First due date",
              op: "min",
              field: "Due date",
            },
            {
              as: "latest_due",
              label: "Last due date",
              op: "max",
              field: "Due date",
            },
            { as: "invoice_count", label: "Invoices", op: "count" },
            sum("Balance due", "outstanding", "Outstanding"),
          ],
          sort: [{ field: "Category", direction: "asc" }],
        },
      ]);
  }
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
      mentionsValue(q, String(n)),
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
