import { chromium } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
await fs.mkdir("runtime/upload-video", { recursive: true });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 960 },
  acceptDownloads: true,
  recordVideo: {
    dir: "runtime/upload-video",
    size: { width: 1440, height: 960 },
  },
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(process.env.TEST_URL || "http://localhost:3000");
await page
  .getByRole("heading", { name: "Ask about your restaurant’s numbers." })
  .waitFor();
await page.getByRole("button", { name: /Did Zomato/ }).waitFor();
await page.screenshot({ path: "docs/welcome.png", fullPage: true });
async function upload(file) {
  await page
    .locator('input[aria-label="Upload Excel file"]')
    .setInputFiles(path.resolve("public/samples/" + file));
  await page.getByText(file, { exact: true }).first().waitFor();
  await page
    .getByRole("heading", { name: "Ask about your restaurant’s numbers." })
    .waitFor();
}
async function ask(q) {
  const n = await page.locator(".answer-card").count();
  await page.getByRole("textbox", { name: "Ask a question" }).fill(q);
  await page
    .getByRole("button", { name: "Send question", exact: true })
    .click();
  await page.locator(".answer-card").nth(n).waitFor({ timeout: 60000 });
  await page.locator(".answer-card").last().scrollIntoViewIfNeeded();
  return page.locator(".answer-card").last();
}
await upload("restaurant-finance-sample.xlsx");
const q =
  "Rank the top 3 outlets by November net sales excluding catering and compare with October as a percentage.";
let a = await ask(q);
assert.equal(
  await a.locator("tbody tr").first().locator("td").first().innerText(),
  "North",
);
assert.match(await a.innerText(), /₹3,50,000.00/);
await page.screenshot({ path: "docs/upload-before.png", fullPage: true });
await page.reload();
await page
  .getByRole("heading", { name: "Ask about your restaurant’s numbers." })
  .waitFor();
await page
  .locator(".workbook-panel")
  .getByText("restaurant-finance-sample.xlsx", { exact: true })
  .waitFor();
await page.getByRole("button", { name: q.slice(0, 85), exact: true }).click();
a = page.locator(".answer-card").last();
await a.waitFor();
assert.match(await a.innerText(), /North/);
const pdfPromise = page.waitForEvent("download");
await a.getByRole("button", { name: "Download PDF", exact: true }).click();
const pdf = await pdfPromise;
await pdf.saveAs("docs/uploaded-workbook-answer.pdf");
assert.equal(
  (await fs.readFile("docs/uploaded-workbook-answer.pdf"))
    .subarray(0, 5)
    .toString(),
  "%PDF-",
);
a = await ask(
  "Show unpaid invoices above 50000 rupees that are more than 30 days overdue grouped by category.",
);
assert.match(await a.innerText(), /Produce/);
assert.match(await a.innerText(), /₹70,000.00/);
a = await ask(
  "What is the average order value by channel in November? Show total net sales and orders. Sort descending by average order value.",
);
assert.match(await a.innerText(), /Catering/);
assert.match(await a.innerText(), /₹1,600.00/);
await page.screenshot({ path: "docs/upload-average.png", fullPage: true });
a = await ask("And October, excluding catering?");
assert.ok(await a.locator("tbody tr").count());
assert.equal(await a.getByText("Catering", { exact: true }).count(), 0);
await upload("restaurant-finance-changed.xlsx");
a = await ask(q);
assert.equal(
  await a.locator("tbody tr").first().locator("td").first().innerText(),
  "East",
);
assert.match(await a.innerText(), /₹5,40,000.00/);
assert.match(await a.innerText(), /80\.00%/);
await page.screenshot({ path: "docs/upload-after.png", fullPage: true });
await a.getByRole("button", { name: /View sources/ }).click();
await page.locator(".raw-table-wrap tbody tr").first().waitFor();
assert.match(await page.locator(".raw-table-wrap").innerText(), /400000/);
await page.getByRole("button", { name: "Close sources", exact: true }).click();
await page.setViewportSize({ width: 390, height: 844 });
assert.equal(
  await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
  false,
);
await page.screenshot({ path: "docs/upload-mobile.png", fullPage: true });
assert.deepEqual(errors, []);
const video = page.video();
await page.close();
await context.close();
await fs.copyFile(await video.path(), "docs/demo-upload.webm");
await browser.close();
console.log(
  "PASS uploaded files, complex rankings, reload/history, PDF, overdue filters, AI AOV, contextual follow-up, changed-cell winner, exact evidence, mobile overflow, no browser errors. Recorded docs/demo-upload.webm.",
);
