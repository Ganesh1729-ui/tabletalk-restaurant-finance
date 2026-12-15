import PDFDocument from "pdfkit";
import type { Answer } from "./types.ts";
import { money } from "./finance.ts";
export function answerPdf(a: Answer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    // PDF base fonts have no rupee glyph. Spell out INR for portable, accurate exports.
    const safe = (s: string) =>
      s
        .replaceAll("₹", "INR ")
        .replaceAll("−", "-")
        .replaceAll("→", "->")
        .replaceAll("’", "'")
        .replaceAll("“", '"')
        .replaceAll("”", '"')
        .replaceAll("–", "-")
        .replaceAll("—", "-");
    const text = (s: string, size = 10, color = "#33433a") => {
      if (doc.y > 742) doc.addPage();
      doc.fontSize(size).fillColor(color).text(safe(s), { lineGap: 4 });
      doc.moveDown(0.55);
    };
    text("TABLETALK / NAMMA OOTA KITCHENS", 10, "#476b53");
    doc.moveDown();
    text(a.title, 25, "#233d2d");
    text(a.period, 11);
    text(`Asked: ${a.question}`, 10);
    doc.moveDown();
    text(a.summary, 12);
    for (const m of a.metrics)
      text(
        `${m.label}: ${m.type === "money" ? money(m.value) : m.type === "percent" ? m.value.toFixed(2) + "%" : m.value}`,
        12,
      );
    doc.moveDown();
    if (a.rows.length) {
      text("BREAKDOWN", 10, "#476b53");
      for (const r of a.rows) {
        const line = a.columns
          .map(
            (c) =>
              `${c.label}: ${r[c.key] === "—" ? "unavailable" : c.type === "money" ? money(Number(r[c.key])) : c.type === "percent" ? Number(r[c.key]).toFixed(2) + "%" : r[c.key]}`,
          )
          .join("  |  ");
        text(line, 9);
      }
    }
    for (const section of a.sections || []) {
      text(section.title, 14);
      for (const r of section.rows)
        text(
          section.columns
            .map(
              (c) =>
                `${c.label}: ${r[c.key] === "—" ? "unavailable" : c.type === "money" ? money(Number(r[c.key])) : c.type === "percent" ? Number(r[c.key]).toFixed(2) + "%" : r[c.key]}`,
            )
            .join(" | "),
          9,
        );
      section.notes.forEach((n) => text(n, 9));
    }
    doc.moveDown();
    text("METHOD & ASSUMPTIONS", 10, "#476b53");
    a.notes.forEach((n) => text(n, 9));
    doc.moveDown();
    text("SOURCE ROWS", 10, "#476b53");
    a.sources.forEach((s) => text(`${s.sheet}: rows ${s.ranges}`, 8));
    text(
      `Generated ${a.createdAt}. Workbook: ${a.sourceFilename || "Restaurant chain dummy data Sep-Nov 2026.xlsx"}. ${a.period}.`,
      8,
    );
    if (a.sourceHash) text(`Source SHA-256: ${a.sourceHash}`, 8);
    doc.end();
  });
}
