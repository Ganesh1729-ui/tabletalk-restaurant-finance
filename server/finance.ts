import { randomUUID } from "node:crypto";
import { bankMatches, cents, date, ranges, sum } from "./data.ts";
import type { Answer, Data, Plan, Ref } from "./types.ts";
import { executeAnalysis } from "./query.ts";
import { formatOverview } from "./overview.ts";

export const money = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n / 100);
const monthName = (m: string) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
const previousMonth = (m: string) => {
  const d = new Date(`${m}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
};
const metric = (label: string, value: number, detail?: string) => ({
  label,
  value,
  type: "money" as const,
  detail,
});
function finish(a: Answer): Answer {
  a.refs = [...new Map(a.refs.map((r) => [`${r.sheet}:${r.row}`, r])).values()];
  const groups = new Map<string, Ref[]>();
  for (const r of a.refs) {
    const list = groups.get(r.sheet) || [];
    list.push(r);
    groups.set(r.sheet, list);
  }
  a.sources = [...groups].map(([sheet, refs]) => ({
    sheet,
    count: refs.length,
    ranges: ranges(refs),
    description: `${refs.length} original ${refs.length === 1 ? "row" : "rows"} used in this answer`,
  }));
  return a;
}
export function calculate(question: string, p: Plan, d: Data): Answer {
  const a: Answer = {
    sourceHash: d.hash,
    sourceFilename: d.filename,
    id: randomUUID(),
    question,
    title: "Workbook analysis",
    summary: "",
    period: p.allTime ? "September–November 2026" : monthName(p.month),
    kind: p.intent,
    metrics: [],
    columns: [],
    rows: [],
    notes: [],
    sources: [],
    refs: [],
    followUps: [],
    plan: p,
    createdAt: new Date().toISOString(),
  };
  const scope = (date: string) =>
    p.allTime
      ? date >= "2026-09-01" && date <= "2026-11-30"
      : date.startsWith(p.month);
  const outlet = (name: string) => !p.outlet || p.outlet === name;
  if (
    (p.intent === "analysis" || p.intent === "overview") &&
    p.analysis &&
    !p.unsupported
  ) {
    const answer = executeAnalysis(a, p.analysis, d);
    return finish(p.intent === "overview" ? formatOverview(answer, d) : answer);
  }
  if (p.unsupported) {
    a.title = "Cannot calculate this from the workbook";
    a.summary = p.unsupported;
    a.followUps = [
      "Which outlet did best last month?",
      "Which vendors are overdue?",
      "How much did Zomato pay us in October?",
    ];
    return finish(a);
  }
  if (p.intent === "aggregator") {
    const payouts = d.payouts.filter(
      (r) => r.aggregator === p.aggregator && scope(r.date) && outlet(r.outlet),
    );
    const sales = d.sales.filter(
      (r) => r.channel === p.aggregator && scope(r.date) && outlet(r.outlet),
    );
    const cash = sum(payouts, (r) => r.received),
      expected = sum(payouts, (r) => r.expected),
      net = sum(sales, (r) => r.net),
      gap = expected - cash;
    const bank = [
      ...new Map(
        payouts
          .flatMap((r) => bankMatches(d.bank, r.utr))
          .map((b) => [b.ref.row, b]),
      ).values(),
    ];
    const bankTotal = sum(bank, (b) => b.credit);
    const cohortSales = d.sales.filter((s) =>
      payouts.some(
        (r) =>
          s.outlet === r.outlet &&
          s.channel === r.aggregator &&
          s.date >= r.from &&
          s.date <= r.to,
      ),
    );
    const cohort = sum(payouts, (r) => r.net);
    const deductions = sum(
      payouts,
      (r) => r.commission + r.gst + r.penalties + r.ads + r.tds,
    );
    a.title = `${p.aggregator} payouts, explained`;
    a.summary = `${p.aggregator} paid ${money(cash)}${p.outlet ? ` to ${p.outlet}` : ""} in ${a.period}. ${gap > 0 ? `${money(gap)} is unreceived or short against the settlement amounts due.` : "All settlement amounts due for this period were received."} Bank credits ${bankTotal === cash ? "match" : "do not match"} the received amount by UTR.`;
    a.metrics = [
      metric("Received in bank", cash, "By payout date"),
      metric("Expected payout", expected, "For the same settlements"),
      metric(
        "Unreceived / short",
        gap,
        gap > 0 ? "Needs follow-up" : "Fully received",
      ),
    ];
    a.columns = [
      { key: "outlet", label: "Outlet" },
      { key: "sales", label: "Calendar net sales", type: "money" },
      { key: "received", label: "Received", type: "money" },
      { key: "expected", label: "Expected", type: "money" },
      { key: "gap", label: "Unreceived / short", type: "money" },
    ];
    a.rows = d.outlets
      .filter((o) => outlet(o.name))
      .map((o) => {
        const rows = payouts.filter((r) => r.outlet === o.name);
        return {
          outlet: o.name,
          sales: sum(
            sales.filter((s) => s.outlet === o.name),
            (s) => s.net,
          ),
          received: sum(rows, (r) => r.received),
          expected: sum(rows, (r) => r.expected),
          gap: sum(rows, (r) => r.expected - r.received),
        };
      })
      .sort((a, b) => Number(b.gap) - Number(a.gap));
    const top = a.rows[0];
    a.notes = [
      `Calendar-month ${p.aggregator} net sales: ${money(net)} (excludes customer GST). Cash received is ${money(net - cash)} below those sales; that difference includes deductions and settlement timing, so it is not all missing money.`,
      `Matched settlement-period POS sales = ${money(sum(cohortSales, (s) => s.net))}; settlement net order value = ${money(cohort)}. Deduct commission ${money(sum(payouts, (r) => r.commission))}, GST on commission ${money(sum(payouts, (r) => r.gst))}, penalties ${money(sum(payouts, (r) => r.penalties))}, ads ${money(sum(payouts, (r) => r.ads))}, and TDS ${money(sum(payouts, (r) => r.tds))}: ${money(cohort)} − ${money(deductions)} = ${money(expected)} expected.`,
      `Only settlements with payout dates in ${a.period} are included above. Their sales periods may cross month boundaries. Blank received amounts count as zero cash received as of 30 November 2026.`,
    ];
    if (top && Number(top.gap) > 0)
      a.notes.unshift(
        `${top.outlet} has the biggest unresolved settlement gap: ${money(Number(top.gap))}.`,
      );
    const grossGap = [...a.rows].sort(
      (a, b) =>
        Number(b.sales) -
        Number(b.received) -
        (Number(a.sales) - Number(a.received)),
    )[0];
    if (grossGap && p.compare) {
      const explanation = `${grossGap.outlet} has the largest calendar sales-to-cash difference: ${money(Number(grossGap.sales) - Number(grossGap.received))}. ${top && Number(top.gap) > 0 ? `${top.outlet} has the largest unresolved settlement gap: ${money(Number(top.gap))}.` : "There are no unresolved settlement gaps in this scope."}`;
      a.summary += " " + explanation;
      a.notes.push(
        "Calendar sales-to-cash difference includes deductions and settlement timing. Unresolved settlement gap compares expected payout with actual receipt for the same settlement cohort.",
      );
    }
    a.refs = [
      ...payouts.map((r) => r.ref),
      ...sales.map((r) => r.ref),
      ...cohortSales.map((r) => r.ref),
      ...bank.map((r) => r.ref),
      ...d.sheets.Outlets.filter((r) =>
        d.outlets
          .filter((o) => outlet(o.name))
          .some((o) => o.code === r.values["Outlet code"]),
      ).map((r) => ({ sheet: "Outlets", row: r.row })),
    ];
    a.followUps = [
      `Compare ${p.aggregator} payouts for each outlet in ${a.period}`,
      `What about ${p.aggregator === "Zomato" ? "Swiggy" : "Zomato"}?`,
      "And the previous month?",
    ];
  } else if (p.intent === "vendors") {
    const invoices = d.invoices.filter(
      (i) =>
        i.balance > 0 &&
        (!p.outlet || i.location === p.outlet) &&
        (!p.vendorId || i.vendor === p.vendorId) &&
        (!p.overdue || i.due < d.asOf),
    );
    const total = sum(invoices, (i) => i.balance),
      overdue = sum(
        invoices.filter((i) => i.due < d.asOf),
        (i) => i.balance,
      );
    const vendorIds = [...new Set(invoices.map((i) => i.vendor))];
    const bank = d.bank.at(-1)!;
    a.title = p.cashImpact
      ? "Paying vendors: the cash impact"
      : p.overdue
        ? "Your overdue vendor payments"
        : "What you owe your vendors";
    a.period = "As of 30 November 2026";
    a.summary = `${vendorIds.length} vendors have ${money(total)} ${p.overdue ? "overdue" : "outstanding"} across ${invoices.length} ${invoices.length === 1 ? "invoice" : "invoices"}${p.outlet ? ` at ${p.outlet}` : ""}. ${p.cashImpact ? `Paying ${p.overdue ? "these overdue balances" : "all these balances"} would leave ${money(bank.balance - total)} in the operating bank account.` : `${money(overdue)} is past its due date.`}`;
    a.metrics = [
      metric(p.overdue ? "Overdue balance" : "Total outstanding", total),
      p.cashImpact
        ? metric("Bank after payment", bank.balance - total)
        : p.overdue
          ? { label: "Open invoices", value: invoices.length, type: "number" }
          : metric("Overdue balance", overdue),
      { label: "Vendors to pay", value: vendorIds.length, type: "number" },
    ];
    a.columns = [
      { key: "vendor", label: "Vendor" },
      { key: "bills", label: "Open bills", type: "number" },
      { key: "balance", label: "Outstanding", type: "money" },
      { key: "overdue", label: "Overdue", type: "money" },
      { key: "oldest", label: "Oldest due" },
    ];
    a.rows = vendorIds
      .map((id) => {
        const bills = invoices.filter((i) => i.vendor === id);
        return {
          vendor: d.vendors.get(id)!,
          id,
          bills: bills.length,
          balance: sum(bills, (i) => i.balance),
          overdue: sum(
            bills.filter((i) => i.due < d.asOf),
            (i) => i.balance,
          ),
          oldest: bills.map((i) => i.due).sort()[0],
        };
      })
      .sort((a, b) => b.balance - a.balance);
    if (p.vendorId) {
      a.title = `${d.vendors.get(p.vendorId)}: open invoices`;
      a.summary = `${d.vendors.get(p.vendorId)} (${p.vendorId}) has ${money(total)} ${p.overdue ? "overdue" : "outstanding"} across ${invoices.length} invoices as of 30 November 2026.${p.cashImpact ? ` Paying these leaves ${money(bank.balance - total)} in bank cash.` : ""}`;
      a.columns = [
        { key: "invoice", label: "Invoice" },
        { key: "location", label: "Billed to" },
        { key: "due", label: "Due date" },
        { key: "total", label: "Invoice total", type: "money" },
        { key: "paid", label: "Paid", type: "money" },
        { key: "balance", label: "Outstanding", type: "money" },
      ];
      a.rows = invoices.map((i) => ({
        invoice: i.id,
        location: i.location,
        due: i.due,
        total: i.total,
        paid: i.paid,
        balance: i.balance,
      }));
    }
    a.notes = [
      "Outstanding is recalculated as invoice total including GST minus amount paid, including partially paid invoices. Vendor ID joins bill aliases to the vendor master.",
      "The source is a 30 November snapshot. An invoice due on 30 November is not overdue that day. Later payments and new invoices are not in this workbook.",
    ];
    if (p.cashImpact) {
      a.notes.unshift(
        `Scenario: ${money(bank.balance)} closing bank balance − ${money(total)} selected vendor payments = ${money(bank.balance - total)}. No new receipts, operating expenses, or financing assumed. This is a scenario from the snapshot, not a current-week cash forecast.`,
      );
      a.refs.push(bank.ref);
    }
    a.refs.push(
      ...invoices.map((i) => i.ref),
      ...d.sheets.Vendors.filter((r) =>
        vendorIds.includes(String(r.values["Vendor ID"])),
      ).map((r) => ({ sheet: "Vendors", row: r.row })),
    );
    a.followUps = [
      p.overdue ? "Show all unpaid vendors" : "Which of these are overdue?",
      "What happens to cash if we pay them all this week?",
      "Show bank balance",
    ];
    if (p.reserve !== undefined) {
      a.notes = a.notes.filter((n) => !n.startsWith("Scenario:"));
      const budget = Math.max(0, bank.balance - p.reserve);
      const ordered = [...invoices].sort(
        (a, b) =>
          a.due.localeCompare(b.due) ||
          a.date.localeCompare(b.date) ||
          a.vendor.localeCompare(b.vendor) ||
          a.id.localeCompare(b.id),
      );
      let spent = 0;
      const selected = ordered.filter((i) => {
        if (spent + i.balance <= budget) {
          spent += i.balance;
          return true;
        }
        return false;
      });
      a.title = "A payment plan that keeps your cash buffer";
      a.summary =
        p.reserve > bank.balance
          ? `Your requested buffer of ${money(p.reserve)} is above the ${money(bank.balance)} bank balance. No payments fit this scenario.`
          : `Keeping ${money(p.reserve)} in bank leaves ${money(budget)} available. You can clear ${selected.length} complete ${p.overdue ? "overdue " : ""}invoices for ${money(spent)}, leaving ${money(bank.balance - spent)} in bank and ${money(total - spent)} of the selected dues unpaid.`;
      a.metrics = [
        metric("Available to pay", budget),
        metric("Planned payments", spent),
        metric("Bank after payment", bank.balance - spent),
      ];
      a.notes.unshift(
        `Scenario arithmetic: ${money(bank.balance)} bank balance − ${money(p.reserve)} requested buffer = ${money(budget)} available (floored at zero). Actual planned payment ${money(spent)} leaves ${money(bank.balance - spent)} in bank. The data is the 30 November snapshot.`,
      );
      a.columns = [
        { key: "vendor", label: "Vendor" },
        { key: "invoice", label: "Invoice" },
        { key: "due", label: "Due date" },
        { key: "amount", label: "Pay", type: "money" },
      ];
      a.rows = selected.map((i) => ({
        vendor: i.name,
        invoice: i.id,
        due: i.due,
        amount: i.balance,
      }));
      a.notes.unshift(
        "Planning rule: work through open invoices by oldest due date first. Pay a complete remaining invoice balance only if it fits the available budget; skip larger invoices that do not fit and continue. This is a transparent rule, not an optimization or a payment instruction. No partial payments or new cash movements are assumed.",
      );
      a.refs.push(bank.ref);
      a.followUps = [
        "Plan overdue vendor payments but keep ₹180 lakh in bank",
        "What happens to cash if we pay all overdue vendors?",
        "Show bank balance",
      ];
    }
  } else if (p.intent === "sales") {
    const sales = d.sales.filter(
      (s) =>
        scope(s.date) &&
        outlet(s.outlet) &&
        (!p.channel || s.channel === p.channel),
    );
    const prev = previousMonth(p.month);
    const prior = d.sales.filter(
      (s) =>
        s.date.startsWith(prev) &&
        outlet(s.outlet) &&
        (!p.channel || s.channel === p.channel),
    );
    const byChannel =
      /channel|dine|takeaway/.test(question.toLowerCase()) && !p.outlet;
    const names = byChannel
      ? [...new Set(sales.map((s) => s.channel))]
      : d.outlets.filter((o) => outlet(o.name)).map((o) => o.name);
    const rows = names
      .map((name) => {
        const s = sales.filter((s) =>
          byChannel ? s.channel === name : s.outlet === name,
        );
        const old = sum(
          prior.filter((s) =>
            byChannel ? s.channel === name : s.outlet === name,
          ),
          (s) => s.net,
        );
        const net = sum(
          sales.filter((s) =>
            byChannel ? s.channel === name : s.outlet === name,
          ),
          (s) => s.net,
        );
        return {
          name,
          net,
          orders: sum(s, (s) => s.orders),
          previous: old,
          growth: old ? ((net - old) / old) * 100 : 0,
        };
      })
      .sort((a, b) => b.net - a.net);
    if (/worst|lowest/.test(question.toLowerCase())) rows.reverse();
    const winner = rows[0];
    const total = sum(sales, (s) => s.net),
      old = sum(prior, (s) => s.net);
    a.title = p.outlet
      ? `${p.outlet}, by the numbers`
      : byChannel
        ? "Where your sales came from"
        : "Your outlets, side by side";
    a.summary = winner
      ? `${winner.name} ${p.outlet ? "recorded" : "led with"} ${money(winner.net)} in net sales in ${a.period}${p.channel ? ` on ${p.channel}` : ""}.${!p.outlet ? ` Total across ${byChannel ? "channels" : "outlets"}: ${money(total)}.` : ""}`
      : "No sales rows match this scope.";
    if (/worst|lowest/.test(question.toLowerCase()) && winner)
      a.summary = `${winner.name} had the lowest net sales in ${a.period}: ${money(winner.net)}. Total across outlets: ${money(total)}.`;
    a.metrics = [
      metric("Net sales", total, "After discounts, before GST"),
      { label: "Orders", value: sum(sales, (s) => s.orders), type: "number" },
      ...(!p.allTime && old
        ? [
            {
              label: "Month-on-month",
              value: ((total - old) / old) * 100,
              type: "percent" as const,
              detail: `vs ${monthName(prev)}`,
            },
          ]
        : []),
    ];
    a.columns = [
      { key: "name", label: byChannel ? "Channel" : "Outlet" },
      { key: "net", label: "Net sales", type: "money" },
      { key: "orders", label: "Orders", type: "number" },
      ...(!p.allTime && old
        ? [{ key: "growth", label: "vs prior month", type: "percent" as const }]
        : []),
    ];
    a.rows = rows;
    a.chart = rows.map((r) => ({
      label: r.name,
      value: r.net,
      ...(!p.allTime && old ? { previous: r.previous } : {}),
    }));
    a.notes = [
      "“Best” is measured by net sales after discounts and loyalty redemption, before GST. This is a revenue ranking; the data does not establish outlet profitability.",
      "Catering is already included in Daily sales. Catering invoices are not added again.",
    ];
    if (!old && !p.allTime)
      a.notes.push(
        "The preceding month is outside the workbook, so no growth comparison is shown.",
      );
    a.refs = [
      ...sales.map((s) => s.ref),
      ...(!p.allTime ? prior.map((s) => s.ref) : []),
    ];
    a.followUps = [
      "Compare sales by channel",
      "And the previous month?",
      "Which vendors are overdue?",
    ];
  } else if (p.intent === "cash") {
    const rows = d.bank.filter((b) => scope(b.date));
    const opening = rows.length
      ? (d.bank[d.bank.indexOf(rows[0]) - 1]?.balance ?? rows[0].balance)
      : 0;
    const closing = rows.at(-1)?.balance || 0;
    const incoming = sum(rows, (b) => b.credit),
      outgoing = sum(rows, (b) => b.debit);
    a.title = "Your cash position";
    a.summary = `The operating bank account closed ${a.period} at ${money(closing)}. ${money(incoming)} came in and ${money(outgoing)} went out; net movement was ${money(incoming - outgoing)}.`;
    a.metrics = [
      metric("Closing bank balance", closing),
      metric("Money in", incoming),
      metric("Money out", outgoing),
    ];
    a.columns = [
      { key: "item", label: "Bank movement" },
      { key: "amount", label: "Amount", type: "money" },
    ];
    a.rows = [
      { item: "Opening bank balance", amount: opening },
      { item: "Deposits", amount: incoming },
      { item: "Withdrawals", amount: -outgoing },
      { item: "Closing bank balance", amount: closing },
    ];
    a.notes = [
      "Bank balance is taken from the last statement row in the selected period and checked against opening balance + deposits − withdrawals. Outlet cash on hand is not included in this bank balance.",
      "The latest bank statement ends on 30 November 2026.",
    ];
    a.refs = rows.map((b) => b.ref);
    a.followUps = [
      "What if we pay all overdue vendors?",
      "How much did Zomato pay us in October?",
    ];
  } else if (p.intent === "purchases") {
    const invoices = d.invoices.filter(
      (i) => scope(i.date) && (!p.outlet || i.location === p.outlet),
    );
    const names = [...new Set(invoices.map((i) => i.location))];
    a.title = "Your purchase spend";
    a.summary = `Purchases total ${money(sum(invoices, (i) => i.total))} including GST across ${invoices.length} invoices in ${a.period}. ${money(sum(invoices, (i) => i.balance))} remains unpaid as of 30 November.`;
    a.metrics = [
      metric(
        "Invoiced incl. GST",
        sum(invoices, (i) => i.total),
      ),
      metric(
        "Paid to date",
        sum(invoices, (i) => i.paid),
      ),
      metric(
        "Outstanding",
        sum(invoices, (i) => i.balance),
      ),
    ];
    a.columns = [
      { key: "location", label: "Billed to" },
      { key: "total", label: "Invoiced", type: "money" },
      { key: "paid", label: "Paid", type: "money" },
      { key: "balance", label: "Outstanding", type: "money" },
    ];
    a.rows = names
      .map((location) => {
        const inv = invoices.filter((i) => i.location === location);
        return {
          location,
          total: sum(inv, (i) => i.total),
          paid: sum(inv, (i) => i.paid),
          balance: sum(inv, (i) => i.balance),
        };
      })
      .sort((a, b) => b.total - a.total);
    a.notes = [
      "Invoice dates are parsed day-first where supplied as text. Central Kitchen and Staff Canteen are separate purchasing locations. Paid amounts are cumulative snapshot values, not payments made during the selected month.",
    ];
    a.refs = invoices.map((i) => i.ref);
    a.followUps = [
      "Which vendors are overdue?",
      "Show purchases for all three months",
    ];
  } else if (p.intent === "variance") {
    const rows = d.sheets["Cash-UPI variance"].filter(
      (r) =>
        scope(date(r.values.Date)) &&
        (!p.outlet ||
          r.values.Outlet === p.outlet ||
          d.outlets.find((o) => o.name === p.outlet)?.code === r.values.Outlet),
    );
    const cash = sum(
      rows,
      (r) =>
        cents(r.values["Cash counted at closing"]) -
        cents(r.values["Cash as per POS"]),
    );
    const upi = sum(
      rows,
      (r) =>
        cents(r.values["UPI as per payment app report"]) -
        cents(r.values["UPI as per POS"]),
    );
    a.title = "Cash and UPI, reconciled";
    a.summary = `The exception log has ${rows.length} entries in ${a.period}: ${money(cash)} cash variance and ${money(upi)} UPI variance, giving ${money(cash + upi)} net variance.`;
    a.metrics = [
      metric("Cash difference", cash),
      metric("UPI difference", upi),
      metric("Net difference", cash + upi),
    ];
    a.columns = [
      { key: "outlet", label: "Outlet" },
      { key: "date", label: "Date" },
      { key: "cash", label: "Cash gap", type: "money" },
      { key: "upi", label: "UPI gap", type: "money" },
      { key: "note", label: "Cashier remarks" },
    ];
    a.rows = rows.map((r) => ({
      outlet: String(r.values.Outlet),
      date: date(r.values.Date),
      cash:
        cents(r.values["Cash counted at closing"]) -
        cents(r.values["Cash as per POS"]),
      upi:
        cents(r.values["UPI as per payment app report"]) -
        cents(r.values["UPI as per POS"]),
      note: String(r.values["Cashier remarks"] || "—"),
    }));
    a.notes = [
      "This is an exception-only log, not a complete cash ledger. Negative differences mean a shortage versus POS. Cash entered instead of UPI can offset between the two and should not be counted twice.",
    ];
    a.refs = rows.map((r) => ({ sheet: "Cash-UPI variance", row: r.row }));
    a.followUps = ["Show bank balance", "Which outlet did best last month?"];
  } else if (p.intent === "catering") {
    const rows = d.sheets["Catering invoices"].filter(
      (r) =>
        (p.allTime || scope(date(r.values["Invoice date"]))) &&
        (!p.outlet || r.values["Billed by outlet"] === p.outlet),
    );
    const bal = (r: (typeof rows)[number]) =>
      cents(r.values["Invoice total"]) - cents(r.values["Amount received"]);
    a.title = "Catering collections";
    a.summary = `${money(sum(rows, bal))} is outstanding on ${rows.length} catering invoices dated in ${a.period}, as of 30 November 2026.`;
    a.metrics = [
      metric(
        "Total invoiced",
        sum(rows, (r) => cents(r.values["Invoice total"])),
      ),
      metric(
        "Received to date",
        sum(rows, (r) => cents(r.values["Amount received"])),
      ),
      metric("Outstanding", sum(rows, bal)),
    ];
    a.columns = [
      { key: "client", label: "Client" },
      { key: "invoice", label: "Invoice" },
      { key: "due", label: "Due date" },
      { key: "balance", label: "Outstanding", type: "money" },
    ];
    a.rows = rows
      .filter((r) => bal(r) > 0)
      .map((r) => ({
        client: String(r.values.Client),
        invoice: String(r.values["Invoice no"]),
        due: date(r.values["Due date"]),
        balance: bal(r),
      }))
      .sort((a, b) => b.balance - a.balance);
    a.notes = [
      "Invoice date selects the cohort. Receipts are amounts received to date in the snapshot. Do not add catering invoices to Daily sales: those events are already included.",
    ];
    a.refs = rows.map((r) => ({ sheet: "Catering invoices", row: r.row }));
    a.followUps = [
      "Show catering receivables for all three months",
      "Which vendors are overdue?",
    ];
  } else if (p.intent === "quality") {
    a.title = "Workbook data quality";
    a.period = "Source integrity · 30 November 2026";
    const passed = d.checks.filter((c) => c.passed).length;
    a.summary = `${passed} of ${d.checks.length} reconciliation checks pass. The source contains ${d.issues.length} types of data issues; they are disclosed and handled explicitly.`;
    a.metrics = [
      { label: "Checks passed", value: passed, type: "number" },
      { label: "Data issue types", value: d.issues.length, type: "number" },
      {
        label: "Source tabs",
        value: Object.keys(d.sheets).length,
        type: "number",
      },
    ];
    a.columns = [
      { key: "issue", label: "Source issue" },
      { key: "count", label: "Rows", type: "number" },
      { key: "handling", label: "How it is handled" },
    ];
    a.rows = d.issues.map((i) => ({
      issue: i.title,
      count: i.count,
      handling: i.detail,
    }));
    a.notes = [
      `Workbook SHA-256: ${d.hash}`,
      "The raw workbook is preserved. Dates and vendor aliases are normalized in memory. Amounts are calculated in integer paise. Summary cells are independent controls, never the source of generated answers.",
    ];
    a.refs = d.issues.flatMap((i) => i.refs);
    a.followUps = [
      "Compare Zomato payouts for each outlet in October",
      "Which vendors are overdue?",
    ];
  } else {
    a.title = "What would you like to know?";
    a.summary =
      "Ask about sales, aggregator settlements, vendor dues, purchases, catering collections, cash and UPI differences, or bank cash. I can compare outlets, explain deductions, and model paying vendor balances from the 30 November snapshot.";
    a.notes = [
      "Available source period: September–November 2026. Try a specific month, outlet, or channel. Follow-up questions remember the current topic and scope.",
    ];
    a.followUps = [
      "How much did Zomato pay us in October, and does it match our sales?",
      "Which vendors haven’t we paid, and how much do we owe them?",
      "Which outlet did best last month?",
    ];
  }
  if (d.checks.some((c) => !c.passed))
    a.notes.push(
      "Source reconciliation checks have failures. Review Data sources → Validation before relying on these figures.",
    );
  return finish(a);
}
export function answerText(a: Answer) {
  if (a.kind === "chat") return a.summary;
  const value = (v: string | number, type?: string) =>
    v === "—"
      ? "unavailable"
      : type === "money"
        ? money(Number(v))
        : type === "percent"
          ? Number(v).toFixed(2) + "%"
          : String(v);
  const sections = [
    { title: a.title, columns: a.columns, rows: a.rows },
    ...(a.sections || []),
  ];
  return (
    `${a.title}\n${a.period}\n${a.sourceFilename || ""}\n\n${a.summary}\n\n` +
    (a.commentary ? `AI commentary (${a.ai?.model})\n${a.commentary}\n\n` : "") +
    a.metrics.map((m) => `${m.label}: ${value(m.value, m.type)}`).join("\n") +
    "\n\n" +
    sections
      .filter((s) => s.rows.length)
      .map(
        (s) =>
          s.title +
          "\n" +
          s.columns.map((c) => c.label).join(" | ") +
          "\n" +
          s.rows
            .map((r) =>
              s.columns.map((c) => value(r[c.key], c.type)).join(" | "),
            )
            .join("\n"),
      )
      .join("\n\n") +
    "\n\n" +
    a.notes.join("\n\n") +
    "\n\nSources: " +
    a.sources.map((s) => `${s.sheet} rows ${s.ranges}`).join("; ")
  );
}
