import ExcelJS from "exceljs";
const w = new ExcelJS.Workbook();
await w.xlsx.readFile("Restaurant chain dummy data Sep-Nov 2026.xlsx");
for (const s of w.worksheets) {
  console.log("\nTAB", s.name, "rows", s.rowCount, "cols", s.columnCount);
  if (["Readme", "Summary", "Outlets", "Bank accounts"].includes(s.name))
    s.eachRow((r, n) => console.log(n, JSON.stringify(r.values)));
  else {
    console.log(
      "HEAD",
      JSON.stringify(s.getRow(s.name === "Vendor payables" ? 3 : 1).values),
    );
    console.log("TAIL", JSON.stringify(s.getRow(s.rowCount).values));
    for (const col of s.name === "Daily sales"
      ? [4, 5, 6]
      : s.name === "Aggregator payouts"
        ? [2, 3, 18, 19]
        : s.name === "Purchase invoices"
          ? [3, 4, 6, 18]
          : []) {
      const vals = new Map<string, number>();
      s.eachRow((r, n) => {
        if (n > 1) {
          const k = JSON.stringify(r.getCell(col).value);
          vals.set(k, (vals.get(k) || 0) + 1);
        }
      });
      console.log("COL", col, [...vals].slice(0, 100));
    }
    if (s.name === "Aggregator payouts")
      s.eachRow((r, n) => {
        if (n > 1 && r.getCell(19).value)
          console.log("REMARK", n, JSON.stringify(r.values));
      });
  }
}
