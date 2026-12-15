import Decimal from "decimal.js";
import { date } from "./data.ts";
import { describeTables } from "./workbook.ts";
import type { Answer, Cell, Column, ColumnType, Data, Ref } from "./types.ts";
import type { AnalysisPlan, Filter, Query } from "./query-schema.ts";
type Value = Cell | Decimal;
type Row = { v: Record<string, Value>; refs: Ref[] };
const numeric = (v: Value | undefined): Decimal | null => {
  if (v === null || v === undefined || v === "" || typeof v === "boolean")
    return null;
  if (Decimal.isDecimal(v)) return v.isFinite() ? v : null;
  const s = String(v)
    .trim()
    .replace(/[₹,\s]/g, "")
    .replace(/^\((.*)\)$/, "-$1");
  try {
    const n = new Decimal(s);
    return n.isFinite() ? n : null;
  } catch {
    return null;
  }
};
const blank = (v: Value | undefined) =>
  v === null || v === undefined || v === "";
const str = (v: Value | undefined) =>
  String(v ?? "")
    .trim()
    .toLowerCase();
function compare(
  a: Value | undefined,
  b: Value | undefined,
  type?: ColumnType,
) {
  if (type === "date") {
    try {
      return date(a as Cell).localeCompare(date(b as Cell));
    } catch {
      return str(a).localeCompare(str(b));
    }
  }
  const x = numeric(a),
    y = numeric(b);
  return x && y ? x.comparedTo(y) : str(a).localeCompare(str(b));
}
function matches(r: Row, f: Filter, types: Record<string, ColumnType>) {
  const v = r.v[f.field];
  if (f.op === "is_blank") return blank(v);
  if (f.op === "not_blank") return !blank(v);
  if (f.op === "contains") return str(v).includes(str(f.value as Cell));
  if (f.op === "in" || f.op === "not_in") {
    const found = (Array.isArray(f.value) ? f.value : [f.value]).some(
      (x) => compare(v, x, types[f.field]) === 0,
    );
    return f.op === "in" ? found : !found;
  }
  if (blank(v) || blank(f.value as Cell))
    return f.op === "eq"
      ? blank(v) && blank(f.value as Cell)
      : f.op === "ne"
        ? !blank(v) || !blank(f.value as Cell)
        : false;
  const c = compare(v, f.value as Cell, types[f.field]);
  return {
    eq: c === 0,
    ne: c !== 0,
    gt: c > 0,
    gte: c >= 0,
    lt: c < 0,
    lte: c <= 0,
  }[f.op];
}
function compute(
  c: Query["derived"][number],
  v: Record<string, Value>,
  asOf: string,
): Value {
  const get = (name: string | number): Value =>
    typeof name === "number"
      ? name
      : name === "$asOf"
        ? asOf
        : (v[name] ?? null);
  const a = get(c.left),
    b = get(c.right);
  if (c.op === "days_between") {
    try {
      const n =
        (Date.parse(date(a as Cell)) - Date.parse(date(b as Cell))) / 86400000;
      return Number.isFinite(n) ? new Decimal(n) : null;
    } catch {
      return null;
    }
  }
  const x = numeric(a) || (c.blankAsZero ? new Decimal(0) : null),
    y = numeric(b) || (c.blankAsZero ? new Decimal(0) : null);
  if (!x || !y) return null;
  switch (c.op) {
    case "add":
      return x.add(y);
    case "subtract":
      return x.sub(y);
    case "multiply":
      return x.mul(y);
    case "divide":
      return y.isZero() ? null : x.div(y);
    case "percentage":
      return y.isZero() ? null : x.div(y).mul(100);
  }
}
const display = (
  v: Value | undefined,
  type: Column["type"],
): string | number => {
  if (blank(v)) return "—";
  const n = numeric(v);
  if (n && type === "money")
    return n.mul(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
  if (n && (type === "number" || type === "percent"))
    return n.toDecimalPlaces(6).toNumber();
  return String(v);
};
export function executeQuery(q: Query, d: Data) {
  const table = describeTables(d).find((t) => t.name === q.sheet);
  if (!table) throw new Error(`Unknown data sheet: ${q.sheet}.`);
  const types: Record<string, ColumnType> = {
      ...table.columns,
      $row: "number",
    },
    labels: Record<string, string> = {};
  const notes: string[] = [];
  let rows: Row[] = d.sheets[q.sheet].map((r) => ({
    v: { ...r.values, $row: r.row },
    refs: [{ sheet: q.sheet, row: r.row }],
  }));
  const requireField = (f: string) => {
    if (f !== "$asOf" && !(f in types))
      throw new Error(`Column "${f}" is not in ${q.sheet}.`);
  };
  for (const join of q.joins) {
    requireField(join.on);
    const target = describeTables(d).find((t) => t.name === join.sheet);
    if (!target || !(join.target in target.columns))
      throw new Error("The join target does not exist.");
    const index = new Map<string, (typeof d.sheets)[string][number]>();
    for (const r of d.sheets[join.sheet]) {
      const key = str(r.values[join.target]);
      if (!key) continue;
      if (index.has(key))
        throw new Error(
          `Cannot join ${join.sheet}: ${join.target} is not unique. Group that table separately to avoid double counting.`,
        );
      index.set(key, r);
    }
    for (const f of join.fields) {
      if (!(f.field in target.columns) || f.as in types)
        throw new Error("Invalid or duplicate joined column.");
      types[f.as] = target.columns[f.field];
    }
    rows = rows.map((r) => {
      const t = index.get(str(r.v[join.on]));
      return {
        v: {
          ...r.v,
          ...Object.fromEntries(
            join.fields.map((f) => [f.as, t?.values[f.field] ?? null]),
          ),
        },
        refs: t ? [...r.refs, { sheet: join.sheet, row: t.row }] : r.refs,
      };
    });
  }
  for (const c of q.derived) {
    requireField(c.left);
    if (typeof c.right === "string") requireField(c.right);
    if (c.as in types)
      throw new Error("Derived columns must have unique names.");
    types[c.as] = c.unit;
    labels[c.as] = c.label;
    for (const r of rows) r.v[c.as] = compute(c, r.v, d.asOf);
  }
  for (const f of [...q.filters, ...(q.comparison?.filters || [])])
    requireField(f.field);
  for (const f of [...q.groupBy, ...q.select]) requireField(f);
  const filter = (fs: Filter[]) =>
    rows.filter((r) => fs.every((f) => matches(r, f, types)));
  const current = filter(q.filters);
  const compareFields = q.comparison?.filters.map((f) => f.field) || [];
  const previous = q.comparison
    ? filter([
        ...q.filters.filter((f) => !compareFields.includes(f.field)),
        ...q.comparison.filters,
      ])
    : [];
  const refs = [...current, ...previous].flatMap((r) => r.refs);
  const columns: Column[] = q.groupBy.map((f) => ({
    key: f,
    label: labels[f] || f,
    type: types[f] === "money" ? "money" : "text",
  }));
  const aggTypes: Record<string, ColumnType> = {};
  for (const a of q.aggregates) {
    if (a.field) requireField(a.field);
    if (a.op !== "count" && !a.field)
      throw new Error("Aggregation requires a source field.");
    if (types[a.as] || aggTypes[a.as])
      throw new Error("Aggregate aliases must be unique.");
    aggTypes[a.as] =
      a.op === "count" || a.op === "distinct_count"
        ? "number"
        : types[a.field!];
    columns.push({
      key: a.as,
      label: a.label,
      type:
        aggTypes[a.as] === "money"
          ? "money"
          : aggTypes[a.as] === "percent"
            ? "percent"
            : "number",
    });
  }
  if (q.comparison && !q.aggregates.length)
    throw new Error("Comparisons require an aggregate.");
  const group = (rs: Row[]) => {
    const groups = new Map<string, { keys: Value[]; rows: Row[] }>();
    for (const r of rs) {
      const keys = q.groupBy.map((f) => r.v[f]),
        id = JSON.stringify(keys.map((v) => v ?? null));
      const g = groups.get(id) || { keys, rows: [] };
      g.rows.push(r);
      groups.set(id, g);
    }
    if (!q.groupBy.length && !groups.size)
      groups.set("[]", { keys: [], rows: [] });
    return groups;
  };
  const aggregate = (rs: Row[], a: Query["aggregates"][number]): Value => {
    if (a.op === "count") return rs.length;
    if (a.op === "distinct_count")
      return new Set(rs.map((r) => r.v[a.field!]).filter((v) => !blank(v)))
        .size;
    const nums = rs.map((r) => numeric(r.v[a.field!]));
    const missing = nums.filter((n) => n === null).length;
    if (missing) {
      const note = `${a.label}: ${missing} blank or non-numeric cell(s) ${a.missingAsZero ? "treated as zero" : "excluded; total is based on available values"}.`;
      if (!notes.includes(note)) notes.push(note);
    }
    const ns = nums.filter((n): n is Decimal => n !== null);
    if (!ns.length) return rs.length ? null : new Decimal(0);
    const total = ns.reduce((s, n) => s.add(n), new Decimal(0));
    return a.op === "sum"
      ? total
      : a.op === "avg"
        ? total.div(a.missingAsZero ? rs.length : ns.length)
        : a.op === "min"
          ? Decimal.min(...ns)
          : Decimal.max(...ns);
  };
  let result: Record<string, Value>[] = [];
  if (q.aggregates.length) {
    const cur = group(current),
      prev = group(previous);
    const keys = q.comparison
      ? new Set([...cur.keys(), ...prev.keys()])
      : cur.keys();
    for (const key of keys) {
      const c = cur.get(key),
        p = prev.get(key),
        v = Object.fromEntries(q.groupBy.map((f, i) => [f, (c || p)!.keys[i]]));
      for (const a of q.aggregates) {
        v[a.as] = aggregate(c?.rows || [], a);
        if (q.comparison) {
          const old = aggregate(p?.rows || [], a),
            now = numeric(v[a.as]),
            was = numeric(old);
          v[a.as + "_previous"] = old;
          v[a.as + "_change"] = now && was ? now.sub(was) : null;
          v[a.as + "_growth"] =
            now && was && !was.isZero() ? now.sub(was).div(was).mul(100) : null;
        }
      }
      result.push(v);
    }
    if (q.comparison)
      for (const a of q.aggregates) {
        aggTypes[a.as + "_previous"] = aggTypes[a.as];
        aggTypes[a.as + "_change"] = aggTypes[a.as];
        aggTypes[a.as + "_growth"] = "percent";
        const type = columns.find((c) => c.key === a.as)!.type;
        columns.push(
          {
            key: a.as + "_previous",
            label: `${a.label} · ${q.comparison.label}`,
            type,
          },
          { key: a.as + "_change", label: `${a.label} change`, type },
          {
            key: a.as + "_growth",
            label: `${a.label} change %`,
            type: "percent",
          },
        );
      }
  } else {
    if (!q.select.length)
      throw new Error("Select detail columns or add an aggregation.");
    columns.push(
      ...q.select
        .filter((f) => !q.groupBy.includes(f))
        .map((f) => ({
          key: f,
          label: labels[f] || f,
          type: (types[f] === "money"
            ? "money"
            : types[f] === "number"
              ? "number"
              : "text") as Column["type"],
        })),
    );
    result = current.map((r) => ({ ...r.v }));
  }
  const available = { ...types, ...aggTypes };
  for (const c of q.calculations) {
    if (
      !(c.left in available) ||
      (typeof c.right === "string" && !(c.right in available))
    )
      throw new Error("Calculation refers to an unknown output field.");
    if (c.as in available)
      throw new Error("Calculation aliases must be unique.");
    available[c.as] = c.unit;
    columns.push({ key: c.as, label: c.label, type: c.unit });
    for (const r of result)
      r[c.as] = compute({ ...c, blankAsZero: false }, r, d.asOf);
  }
  for (const f of [...q.having, ...q.sort])
    if (!(f.field in available))
      throw new Error(`Unknown result field ${f.field}.`);
  result = result.filter((v) =>
    q.having.every((f) => matches({ v, refs: [] }, f, available)),
  );
  const totalGroups = result.length;
  if (q.sort.length)
    result.sort((a, b) => {
      for (const s of q.sort) {
        if (blank(a[s.field]) || blank(b[s.field])) {
          if (blank(a[s.field]) !== blank(b[s.field]))
            return blank(a[s.field]) ? 1 : -1;
          continue;
        }
        const c = compare(a[s.field], b[s.field], available[s.field]);
        if (c) return c * (s.direction === "asc" ? 1 : -1);
      }
      return !q.aggregates.length &&
        q.sort.some(
          (s) => available[s.field] === "date" && s.direction === "desc",
        )
        ? Number(b.$row) - Number(a.$row)
        : 0;
    });
  result = result.slice(0, q.limit);
  notes.unshift(
    `${current.length} matching rows in ${q.sheet}${previous.length ? `; ${previous.length} comparison rows` : ""}. ${q.filters.length ? "Filters: " + q.filters.map((f) => `${f.field} ${f.op} ${Array.isArray(f.value) ? f.value.join(", ") : (f.value ?? "")}`).join("; ") + "." : "No row filters."}`,
  );
  if (totalGroups > q.limit)
    notes.push(
      `Showing ${q.limit} of ${totalGroups} results. Source totals use all matching rows.`,
    );
  if (q.comparison)
    notes.push(
      `Comparison: ${q.comparison.label}; ${q.comparison.filters.map((f) => `${f.field} ${f.op} ${f.value}`).join("; ")}. Growth is (current − comparison) / comparison × 100; a zero comparison has no percentage.`,
    );
  const metrics = q.aggregates
    .filter((a) => a.op === "sum" || a.op === "count")
    .slice(0, 4)
    .map((a) => ({
      label: a.label + " · all matching rows",
      value: display(
        aggregate(current, a),
        aggTypes[a.as] === "money" ? "money" : "number",
      ),
      type:
        aggTypes[a.as] === "money" ? ("money" as const) : ("number" as const),
    }))
    .filter(
      (m): m is { label: string; value: number; type: "money" | "number" } =>
        typeof m.value === "number",
    );
  return {
    title: q.title,
    columns,
    rows: result.map((r) =>
      Object.fromEntries(
        columns.map((c) => [c.key, display(r[c.key], c.type)]),
      ),
    ),
    notes,
    refs,
    metrics,
    bindings: q.aggregates.length
      ? Object.fromEntries(
          q.aggregates.map((agg) => [agg.as, aggregate(current, agg)]),
        )
      : result[0] || {},
  };
}
export function combineResults(
  plan: AnalysisPlan,
  results: ReturnType<typeof executeQuery>[],
) {
  return plan.combinations.map((c) => {
    const get = (ref: typeof c.left) => {
      const r = results[ref.query];
      if (!r || !(ref.field in r.bindings))
        throw new Error(
          `Unknown cross-section field ${ref.query}.${ref.field}.`,
        );
      return numeric(r.bindings[ref.field]);
    };
    const left = get(c.left),
      right = get(c.right);
    if (!left || !right) return { label: c.label, value: "—", type: c.unit };
    const v = compute(
      {
        as: "result",
        label: c.label,
        op: c.op,
        left: "a",
        right: "b",
        unit: c.unit,
        blankAsZero: false,
      },
      { a: left, b: right },
      "",
    );
    return { label: c.label, value: display(v, c.unit), type: c.unit };
  });
}
export function executeAnalysis(
  a: Answer,
  plan: AnalysisPlan,
  d: Data,
): Answer {
  const sections = plan.queries.map((q) => executeQuery(q, d));
  const combined = combineResults(plan, sections);
  const first = sections[0];
  a.title = plan.title;
  a.period = `Data through ${d.asOf}`;
  a.columns = first.columns;
  a.rows = first.rows;
  a.metrics = [
    ...combined.filter(
      (
        m,
      ): m is {
        label: string;
        value: number;
        type: "money" | "number" | "percent";
      } => typeof m.value === "number",
    ),
    ...first.metrics,
  ];
  a.sections = sections.slice(1).map(({ title, columns, rows, notes }) => ({
    title,
    columns,
    rows,
    notes,
  }));
  a.refs = sections.flatMap((s) => s.refs);
  a.notes = [
    ...first.notes,
    ...d.issues
      .filter(
        (i) =>
          i.code === "cutoff-assumption" ||
          i.code === "invalid-date" ||
          i.code === "formula-cache",
      )
      .slice(0, 5)
      .map((i) => i.detail),
    ...plan.notes,
    `Workbook: ${d.filename}. Monetary inputs are rupees; calculations use decimal arithmetic and are rounded to paise for display. Blank means unavailable, not automatically zero.`,
  ];
  const format = (v: string | number, type: Column["type"]) =>
    v === "—"
      ? "unavailable"
      : type === "money"
        ? new Intl.NumberFormat("en-IN", {
            style: "currency",
            currency: "INR",
            maximumFractionDigits: 2,
          }).format(Number(v) / 100)
        : type === "percent"
          ? Number(v).toFixed(2) + "%"
          : String(v);
  a.summary = first.rows.length
    ? first.rows
        .slice(0, Math.min(3, first.rows.length))
        .map((r) =>
          first.columns
            .map((c) => `${c.label}: ${format(r[c.key], c.type)}`)
            .join(" · "),
        )
        .join("\n")
    : "No rows match these filters. Review the filters below or ask for a wider period.";
  if (sections.length > 1)
    a.summary += `\n${sections.length} result sections below.`;
  if (combined.length)
    a.summary =
      combined.map((c) => `${c.label}: ${format(c.value, c.type)}`).join("\n") +
      "\n" +
      a.summary;
  for (const c of plan.combinations)
    a.notes.push(
      `${c.label}: section ${c.left.query + 1} (${c.left.field}) ${c.op} section ${c.right.query + 1} (${c.right.field}). Aggregates use all matching rows; detail queries use their first sorted row. This is a snapshot scenario and assumes no other movements.`,
    );
  a.followUps = ["Show the source rows", "Break this down by outlet"];
  return a;
}
