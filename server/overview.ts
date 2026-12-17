import { analysisSchema } from "./query-schema.ts";
import { describeTables } from "./workbook.ts";
import { mentionedMonths } from "./periods.ts";
import { date } from "./data.ts";
import type { Answer, Data, Plan } from "./types.ts";

const summaryWord = /\b(summary|summery|overview|summari[sz]e)\b/i;
// "Tell me about finance" asks for an explanation. A possessive points
// at the active workbook, including a file uploaded in this conversation.
export const personalFinance =
  /\b(?:my|our|this)\s+(?:(?:restaurant|company|business)(?:['’]s)?\s+)?(?:finances?|financial(?:s|\s+(?:health|position|situation|performance|status))?|money)\b|\b(?:my|our)\s+(?:restaurant|business|company)\s+(?:doing|performing)\b|\bhow\s+are\s+we\s+doing\s+financially\b/i;
const generalWords =
  /\b(give|show|send|provide|share|me|us|with|a|an|the|please|can|could|would|will|you|i|want|need|to|see|of|for|on|in|from|this|that|my|our|your|all|available|entire|whole|overall|quick|brief|short|detailed|full|financial|finance|business|company|restaurant|workbook|spreadsheet|excel|file|uploaded|data|dataset|performance|summary|summery|overview|summari[sz]e|last|latest|recorded|previous|month|and|what|about|how|same|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec|20\d{2})\b/gi;
const labelMonth = (m: string) =>
  new Date(m + "-01T00:00:00Z").toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
const priorMonth = (m: string) => {
  const at = new Date(m + "-01T00:00:00Z");
  at.setUTCMonth(at.getUTCMonth() - 1);
  return at.toISOString().slice(0, 7);
};
export function overviewPlan(
  question: string,
  d: Data,
  previous?: Plan,
  selectedOutlet?: string,
): Plan | undefined {
  let q = question.trim().toLowerCase();
  const hasSummary = summaryWord.test(q);
  const personal = personalFinance.test(q);
  const follow =
    previous?.intent === "overview" &&
    /^(and|what about|how about|same)\b/.test(q);
  if (!hasSummary && !personal && !follow) return;
  if (
    !personal &&
    /\b(?:summary|overview)\s+of\s+(?:the\s+)?(?:finance|finances)[.?!]*$/.test(
      q,
    )
  )
    return;
  const months = mentionedMonths(q, d);
  const periodFollow =
    follow && (months.length === 1 || /previous month/.test(q));
  if (!hasSummary && !personal && !periodFollow) return;
  if (
    hasSummary &&
    previous &&
    !previous.unsupported &&
    /\bthat\b|previous (answer|response)|above|this (answer|response)/.test(q)
  )
    return { ...previous };
  const named = d.outlets.filter(
    (o) => q.includes(o.name.toLowerCase()) || q.includes(o.code.toLowerCase()),
  );
  if (named.length > 1) return;
  const outlet =
    named[0] ||
    d.outlets.find(
      (o) => o.name === (selectedOutlet || (periodFollow && previous?.outlet)),
    );
  if (outlet)
    q = q
      .replace(outlet.name.toLowerCase(), "")
      .replace(outlet.code.toLowerCase(), "");
  if (personal)
    q = q
      .replace(personalFinance, "")
      .replace(
        /\b(tell|explain|describe|analy[sz]e|review|check|doing|looking|look|is|are|does|was|were|like|going|overall|at|hi|hello|hey)\b/g,
        "",
      );
  const remaining = q.replace(generalWords, "").replace(/[\s,.?!:;'-]/g, "");
  if (remaining || months.length > 1 || /\bthis month\b/.test(q)) return;
  if (!months.length && /\b20\d{2}\b/.test(q)) return;
  const month =
    months[0] ||
    (/previous month/.test(q)
      ? priorMonth(previous?.month || d.asOf.slice(0, 7))
      : undefined);
  const tables = describeTables(d),
    queries: unknown[] = [],
    notes: string[] = [];
  const field = (t: (typeof tables)[number], r: RegExp) =>
    Object.keys(t.columns).find((c) => r.test(c));
  const range = (column: string) => {
    if (!month) return [];
    const end = new Date(month + "-01T00:00:00Z");
    end.setUTCMonth(end.getUTCMonth() + 1);
    return [
      { field: column, op: "gte", value: month + "-01" },
      { field: column, op: "lt", value: end.toISOString().slice(0, 10) },
    ];
  };
  const sum = (column: string, as: string, label: string) => ({
    field: column,
    as,
    label,
    op: "sum",
  });
  const sales = tables.find((t) => field(t, /^net sales$|^revenue$/i));
  if (sales) {
    const amount = field(sales, /^net sales$|^revenue$/i)!,
      outlet = field(sales, /^outlet$|^location$/i),
      orders = field(sales, /^orders$/i),
      dt = field(sales, /^date$|sales date|transaction date/i);
    queries.push({
      title:
        "Sales by outlet" +
        (month ? " · " + labelMonth(month) : " · all recorded dates"),
      sheet: sales.name,
      filters: dt ? range(dt) : [],
      groupBy: outlet ? [outlet] : [],
      aggregates: [
        sum(amount, "summary_sales", "Net sales"),
        ...(orders ? [sum(orders, "summary_orders", "Orders")] : []),
      ],
      sort: [{ field: "summary_sales", direction: "desc" }],
      limit: 5,
    });
    if (month && !dt)
      notes.push(
        `${sales.name} has no date column; its sales total covers all recorded rows.`,
      );
  }
  const payouts = tables.find(
    (t) => field(t, /^payout expected$/i) && field(t, /^amount received$/i),
  );
  if (payouts) {
    const dt = field(payouts, /^payout date$/i),
      agg = field(payouts, /^aggregator$/i);
    queries.push({
      title:
        "Recorded aggregator settlements" +
        (month ? " · " + labelMonth(month) : " · due through " + d.asOf),
      sheet: payouts.name,
      filters: dt
        ? [...range(dt), { field: dt, op: "lte", value: d.asOf }]
        : [],
      groupBy: agg ? [agg] : [],
      aggregates: [
        sum(
          field(payouts, /^payout expected$/i)!,
          "summary_expected",
          "Expected",
        ),
        {
          ...sum(
            field(payouts, /^amount received$/i)!,
            "summary_received",
            "Recorded receipts",
          ),
          missingAsZero: true,
        },
      ],
      calculations: [
        {
          as: "summary_gap",
          label: "Expected less recorded receipts",
          op: "subtract",
          left: "summary_expected",
          right: "summary_received",
          unit: "money",
        },
      ],
    });
    notes.push(
      "Aggregator totals use payout date and exclude payouts scheduled after the snapshot. Blank received cells mean zero recorded receipts; expected less received is a recorded settlement gap, not proof of non-payment.",
    );
  }
  const invoices = tables.find(
    (t) =>
      field(t, /^due date$/i) &&
      (field(t, /^balance due$|^outstanding$/i) ||
        (field(t, /^invoice total$/i) && field(t, /^amount paid$/i))),
  );
  if (invoices) {
    const recorded = field(invoices, /^balance due$|^outstanding$/i),
      balance = recorded || "summary_balance",
      vendor =
        field(invoices, /^vendor id$/i) ||
        field(invoices, /^vendor$|^vendor name/i),
      due = field(invoices, /^due date$/i)!;
    const derived = recorded
      ? []
      : [
          {
            as: balance,
            label: "Calculated unpaid balance",
            op: "subtract",
            left: field(invoices, /^invoice total$/i)!,
            right: field(invoices, /^amount paid$/i)!,
            unit: "money",
          },
        ];
    const common = { sheet: invoices.name, derived };
    queries.push(
      {
        ...common,
        title: "Unpaid invoices · snapshot " + d.asOf,
        filters: [{ field: balance, op: "gt", value: 0 }],
        aggregates: [
          sum(balance, "summary_outstanding", "Vendor outstanding"),
          { as: "summary_bills", label: "Unpaid invoices", op: "count" },
          ...(vendor
            ? [
                {
                  as: "summary_vendors",
                  label: "Vendors",
                  op: "distinct_count",
                  field: vendor,
                },
              ]
            : []),
        ],
      },
      {
        ...common,
        title: "Overdue invoices · as of " + d.asOf,
        filters: [
          { field: balance, op: "gt", value: 0 },
          { field: due, op: "lt", value: d.asOf },
        ],
        aggregates: [
          sum(balance, "summary_overdue", "Overdue"),
          {
            as: "summary_overdue_bills",
            label: "Overdue invoices",
            op: "count",
          },
        ],
      },
    );
    if (!recorded)
      notes.push(
        "Unpaid balances are calculated from invoice total minus amount paid.",
      );
    notes.push(
      "Unpaid and overdue figures use the recorded snapshot at " +
        d.asOf +
        ". Due today is not overdue. Earlier payment snapshots are not reconstructed.",
    );
  }
  const bank = tables.find(
    (t) =>
      field(t, /^balance$/i) &&
      field(t, /txn date|transaction date|^date$/i) &&
      (/bank/i.test(t.name) || field(t, /withdrawal|deposit|narration/i)),
  );
  if (bank && !outlet) {
    const dt = field(bank, /txn date|transaction date|^date$/i)!;
    queries.push({
      title: "Latest recorded bank cash",
      sheet: bank.name,
      select: [dt, field(bank, /^balance$/i)!],
      sort: [
        { field: dt, direction: "desc" },
        { field: "$row", direction: "desc" },
      ],
      limit: 1,
    });
    notes.push(
      "Bank cash is the latest recorded running balance; same-day entries use the last Excel row. It is not a live bank feed or a sum of running balances.",
    );
  }
  if (!queries.length)
    for (const t of tables.slice(0, 5)) {
      const money = Object.entries(t.columns)
        .filter(([c, type]) => type === "money" && !/balance/i.test(c))
        .slice(0, 3);
      queries.push({
        title: t.name + " · recorded rows",
        sheet: t.name,
        aggregates: [
          { as: "summary_records", label: "Records", op: "count" },
          ...money.map(([c], i) => sum(c, "summary_value_" + i, c)),
        ],
      });
    }
  if (!queries.length) return;
  notes.unshift(
    month
      ? `Transaction summary: ${labelMonth(month)}. Balance snapshots are separately dated.`
      : "Transaction summary covers all available dates in the selected workbook. Balance snapshots are separately dated.",
  );
  const analysis = analysisSchema.parse({
    title:
      (outlet ? outlet.name + " summary" : "Workbook summary") +
      (month ? " · " + labelMonth(month) : ""),
    queries: queries.slice(0, 5),
    notes,
  });
  // Only the original workbook exposes an outlet selector. Its bank
  // statement belongs to the whole company, never to an individual outlet.
  if (outlet) {
    for (const query of analysis.queries) {
      if (query.sheet === "Daily sales")
        query.filters.push({ field: "Outlet", op: "eq", value: outlet.name });
      else if (query.sheet === "Aggregator payouts")
        query.filters.push({
          field: "Restaurant ID",
          op: "in",
          value: [outlet.swiggy, outlet.zomato],
        });
      else if (query.sheet === "Purchase invoices")
        query.filters.push({ field: "Bill to", op: "eq", value: outlet.name });
      else return;
    }
    analysis.notes.push(
      `Only ${outlet.name} is included. Bank cash is shared across outlets and is omitted here.`,
    );
  }
  return {
    intent: "overview",
    outlet: outlet?.name,
    month: month || d.asOf.slice(0, 7),
    aggregator: "Zomato",
    overdue: false,
    cashImpact: false,
    compare: false,
    allTime: !month,
    analysis,
  };
}

export function formatOverview(a: Answer, d: Data): Answer {
  const parts = [
    {
      title: a.plan.analysis!.queries[0].title,
      columns: a.columns,
      rows: a.rows,
      notes: a.notes,
    },
    ...(a.sections || []),
  ];
  const find = (key: string) =>
    parts.find((p) => p.columns.some((c) => c.key === key));
  const number = (v: unknown) => (typeof v === "number" ? v : undefined);
  const money = (v: number) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(v / 100);
  const incomplete = (p: (typeof parts)[number]) =>
    p.notes.some((n) =>
      /could not be evaluated|excluded; total is based on available/.test(n),
    );
  const lines: string[] = [],
    metrics: Answer["metrics"] = [];
  const sale = find("summary_sales");
  if (sale) {
    const total = a.metrics.find((m) => m.label.startsWith("Net sales ·"));
    if (total) {
      const orders = a.metrics.find((m) => m.label.startsWith("Orders ·"));
      lines.push(
        `${incomplete(sale) ? "Known net sales" : "Net sales"}: ${money(total.value)}${orders ? " across " + orders.value.toLocaleString("en-IN") + " orders" : ""}.`,
      );
      metrics.push({
        ...total,
        label: incomplete(sale) ? "Known net sales" : "Net sales",
      });
    }
    const first = sale.rows[0],
      group = sale.columns.find((c) => c.type === "text");
    if (
      first &&
      group &&
      !a.plan.outlet &&
      number(first.summary_sales) !== undefined
    )
      lines.push(
        `Top outlet by net sales: ${first[group.key]} (${money(Number(first.summary_sales))}).`,
      );
  }
  const payout = find("summary_received");
  if (payout) {
    const received = payout.rows.reduce(
        (s, r) => s + (number(r.summary_received) || 0),
        0,
      ),
      gap = payout.rows.reduce((s, r) => s + (number(r.summary_gap) || 0), 0);
    lines.push(
      `Aggregator recorded receipts: ${money(received)}; expected less recorded receipts: ${money(gap)}.`,
    );
  }
  for (const [key, label] of [
    ["summary_outstanding", "Vendor outstanding"],
    ["summary_overdue", "Overdue"],
  ] as const) {
    const part = find(key),
      value = part && number(part.rows[0]?.[key]);
    if (part && value !== undefined) {
      const known = incomplete(part),
        vendors =
          key === "summary_outstanding"
            ? number(part.rows[0]?.summary_vendors)
            : undefined;
      lines.push(
        `${known ? "Known " + label.toLowerCase() : label}: ${money(value)}${vendors !== undefined ? " across " + vendors + " vendors" : ""}${known ? " (incomplete balances flagged below)" : ""}.`,
      );
      metrics.push({
        label: known ? "Known " + label.toLowerCase() : label,
        value,
        type: "money",
      });
    }
  }
  const bank = parts.find((p) => p.title === "Latest recorded bank cash"),
    bankKey = bank?.columns.find((c) => /^balance$/i.test(c.key))?.key,
    bankValue = bank && bankKey ? number(bank.rows[0]?.[bankKey]) : undefined;
  if (bank && bankValue !== undefined) {
    const dateColumn = bank.columns.find((c) => c.key !== bankKey);
    lines.push(
      `Latest bank cash: ${money(bankValue)}${dateColumn ? " as of " + bank.rows[0][dateColumn.key] : ""}.`,
    );
    metrics.push({
      label: "Latest bank cash",
      value: bankValue,
      type: "money",
    });
  }
  if (!lines.length)
    for (const p of parts) {
      const r = p.rows[0];
      if (r)
        lines.push(
          `${p.title}: ` +
            p.columns
              .map(
                (c) =>
                  `${c.label} ${r[c.key] === "—" ? "unavailable" : c.type === "money" ? money(Number(r[c.key])) : r[c.key]}`,
              )
              .join("; ") +
            ".",
        );
    }
  a.summary = lines.join("\n");
  a.metrics = metrics.length ? metrics : a.metrics;
  const transactionDates = a.plan
    .analysis!.queries.flatMap((q) => {
      const dateField = Object.keys(d.sheets[q.sheet]?.[0]?.values || {}).find(
        (c) => /^(date|payout date|sales date|transaction date)$/i.test(c),
      );
      return dateField
        ? d.sheets[q.sheet]
            .map((r) => {
              try {
                return date(r.values[dateField]);
              } catch {
                return "";
              }
            })
            .filter((value) => !!value && value <= d.asOf)
        : [];
    })
    .sort();
  a.period =
    (a.plan.allTime
      ? transactionDates.length
        ? transactionDates[0] + " – " + transactionDates.at(-1)
        : "All available records"
      : labelMonth(a.plan.month)) +
    " · balance snapshot " +
    d.asOf;
  a.notes.push(
    ...parts
      .slice(1)
      .flatMap((p) =>
        p.notes.filter((n) =>
          /could not be evaluated|excluded; total is based on available/.test(
            n,
          ),
        ),
      ),
  );
  if (d.generic)
    a.notes.push(
      "Upload checks confirm that rows were read; they do not certify the workbook’s accounting.",
    );
  else
    a.notes.push(
      `${d.checks.filter((c) => c.passed).length}/${d.checks.length} original workbook reconciliation controls passed.`,
    );
  a.followUps = [
    "Which vendors are overdue?",
    "Show the source rows",
    "Show sales by channel for " + a.plan.month,
  ];
  return a;
}
