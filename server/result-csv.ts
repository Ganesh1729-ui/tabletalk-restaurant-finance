import type { Answer } from "./types.ts";
const csv = (v: unknown) => {
  const s = String(v ?? "");
  return (
    '"' +
    (/^[=+\-@\t\r]/.test(s) && !/^\-\d+(?:\.\d+)?$/.test(s)
      ? "'" + s
      : s
    ).replaceAll('"', '""') +
    '"'
  );
};
export function resultCsv(a: Answer) {
  const lines = [
    ["Question", a.question],
    ["Workbook", a.sourceFilename || ""],
    ["Workbook SHA-256", a.sourceHash || ""],
    ["Period", a.period],
    ["Summary", a.summary],
    [],
  ];
  if (a.metrics.length) {
    lines.push(["Metrics"], ["Metric", "Value", "Unit"]);
    for (const m of a.metrics)
      lines.push([
        m.label,
        m.type === "money" ? (m.value / 100).toFixed(2) : String(m.value),
        m.type === "money" ? "INR" : m.type === "percent" ? "%" : "number",
      ]);
    lines.push([]);
  }
  for (const s of [
    { title: a.title, columns: a.columns, rows: a.rows, notes: a.notes },
    ...(a.sections || []),
  ]) {
    lines.push(
      [s.title],
      s.columns.map(
        (c) =>
          c.label +
          (c.type === "money" ? " (INR)" : c.type === "percent" ? " (%)" : ""),
      ),
    );
    for (const r of s.rows)
      lines.push(
        s.columns.map((c) =>
          r[c.key] === "—"
            ? ""
            : c.type === "money"
              ? (Number(r[c.key]) / 100).toFixed(2)
              : String(r[c.key]),
        ),
      );
    lines.push([]);
  }
  for (const source of a.sources)
    lines.push(["Source", source.sheet, "Excel rows", source.ranges]);
  lines.push([], ["Method and data notes"]);
  for (const note of a.notes) lines.push([note]);
  for (const section of a.sections || [])
    for (const note of section.notes) lines.push([section.title, note]);
  return "\uFEFF" + lines.map((line) => line.map(csv).join(",")).join("\r\n");
}
