type Meta = {
  asOf: string;
  tables?: { name: string; rows: number; columns: Record<string, string> }[];
};
export function workbookQuestions(meta: Meta) {
  const result: {
    title: string;
    description: string;
    prompt: string;
    kind: "sales" | "invoices" | "bank" | "table";
  }[] = [];
  for (const table of meta.tables || []) {
    const fields = Object.keys(table.columns),
      field = (re: RegExp) => fields.find((f) => re.test(f)),
      date = field(/date/i),
      sales = field(/^net sales$|revenue/i),
      outlet = field(/^outlet$|location/i),
      channel = field(/^channel$/i),
      orders = field(/^orders$/i);
    if (sales) {
      result.push({
        kind: "sales",
        title: outlet ? "Sales by outlet" : "Total sales",
        description: date
          ? `Latest recorded month · ${meta.asOf.slice(0, 7)}`
          : `${table.name} · all recorded rows`,
        prompt: `Show ${sales}${outlet ? " by " + outlet : ""}${date ? " for last month" : ""} from the ${JSON.stringify(table.name)} sheet. Include all channels.`,
      });
      if (orders && channel)
        result.push({
          kind: "sales",
          title: "Average order value by channel",
          description: "Total net sales divided by total orders.",
          prompt: `Show average order value by channel${date ? " for last month" : ""}, including net sales and orders. Include all channels.`,
        });
    } else if (field(/^due date$/i) && field(/^balance due$/i))
      result.push({
        kind: "invoices",
        title: "Oldest unpaid invoices",
        description: "Invoice balances and days overdue.",
        prompt:
          "List the 5 oldest unpaid invoices with invoice ID, vendor, due date, balance and days overdue.",
      });
    else if (/bank/i.test(table.name) && field(/^balance$/i))
      result.push({
        kind: "bank",
        title: "Latest bank balance",
        description: "Use the latest transaction, including same-day order.",
        prompt: `Show the latest recorded bank Balance in ${JSON.stringify(table.name)}, with its transaction date. Use the last Excel row when dates tie.`,
      });
  }
  if (!result.length)
    for (const table of (meta.tables || []).slice(0, 3))
      result.push({
        kind: "table",
        title: `Browse ${table.name}`,
        description: `${table.rows.toLocaleString("en-IN")} imported rows`,
        prompt: `Show the first 10 recorded rows from ${JSON.stringify(table.name)}, with the available column names.`,
      });
  return result.slice(0, 4);
}
