import { chromium } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
await fs.mkdir("runtime/year-end-video", { recursive: true });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  acceptDownloads: true,
  permissions: ["clipboard-read", "clipboard-write"],
  recordVideo: {
    dir: "runtime/year-end-video",
    size: { width: 1440, height: 1000 },
  },
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(process.env.TEST_URL || "http://localhost:3000");
await page
  .locator('input[aria-label="Upload Excel file"]')
  .setInputFiles(
    path.resolve("public/samples/restaurant-year-end-sample.xlsx"),
  );
await page
  .locator(".workbook-panel")
  .getByText("restaurant-year-end-sample.xlsx", { exact: true })
  .waitFor();
assert.equal(
  await page
    .getByRole("button", { name: "All questions", exact: true })
    .isVisible(),
  false,
);
assert.match(await page.locator(".question-grid").innerText(), /2027-01/);
async function ask(q) {
  const n = await page.locator(".answer-card").count();
  const input = page.getByRole("textbox", { name: "Ask a question" });
  await input.fill("");
  await input.pressSequentially(q, { delay: 12 });
  await input.press("Enter");
  const answer = page.locator(".answer-card").nth(n);
  await answer.waitFor({ timeout: 60000 });
  await answer.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1400);
  return answer;
}
let a = await ask(
  "Rank outlets by net sales growth from December 2026 to January 2027, excluding catering, worst growth first.",
);
assert.equal(
  await a.locator("tbody tr").first().locator("td").first().innerText(),
  "Market",
);
assert.match(await a.innerText(), /13.33%/);
await a.screenshot({ path: "docs/year-end-growth.png" });
a = await ask(
  "Show January 2027 net sales and orders by channel, and average order value. Include refunds, exclude catering.",
);
assert.match(await a.innerText(), /-₹1,500.25/);
assert.match(await a.innerText(), /unavailable/);
a = await ask(
  "Which vendors are overdue and what bank cash remains if we pay their recorded Balance due?",
);
assert.ok(await a.locator(".partial-data").isVisible());
assert.match(await a.innerText(), /cash after paying overdue: unavailable/i);
await a.screenshot({ path: "docs/year-end-partial.png" });
a = await ask(
  "Use Invoice total minus Amount paid to calculate outstanding for each invoice. Which vendors are overdue, and how much bank cash remains after paying all overdue balances?",
);
assert.match(await a.innerText(), /₹17,899.35/);
assert.match(await a.innerText(), /₹7,100.65/);
await a.screenshot({ path: "docs/year-end-cash.png" });
const csvEvent = page.waitForEvent("download");
await a
  .getByRole("button", { name: "Download result CSV", exact: true })
  .click();
const csv = await csvEvent;
await csv.saveAs("docs/year-end-result.csv");
assert.match(await fs.readFile("docs/year-end-result.csv", "utf8"), /17899.35/);
const pdfEvent = page.waitForEvent("download");
await a.getByRole("button", { name: "Download PDF", exact: true }).click();
await (await pdfEvent).saveAs("docs/year-end-answer.pdf");
assert.equal(
  (await fs.readFile("docs/year-end-answer.pdf")).subarray(0, 5).toString(),
  "%PDF-",
);
await a.getByRole("button", { name: "Copy answer", exact: true }).click();
await page.getByText("Answer copied", { exact: true }).waitFor();
await a
  .getByRole("button", { name: "Show the source rows", exact: true })
  .click();
await page.locator(".raw-table-wrap tbody tr").first().waitFor();
assert.match(await page.locator(".raw-table-wrap").innerText(), /N\/A/);
await page.getByRole("button", { name: "Close sources", exact: true }).click();
const docEvent = page.waitForEvent("download");
await page.getByRole("link", { name: "Documentation", exact: true }).click();
const document = await docEvent;
assert.equal(document.suggestedFilename(), "TableTalk-Documentation.md");
await page.setViewportSize({ width: 390, height: 844 });
assert.equal(
  await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
  false,
);
await a.screenshot({ path: "docs/year-end-mobile.png" });
assert.deepEqual(errors, []);
const video = page.video();
await page.close();
await context.close();
await fs.copyFile(await video.path(), "docs/demo-year-end.webm");
await browser.close();
console.log(
  "PASS year-end workbook UI, adaptive suggestions, growth ranking, refunds, partial-data warning, derived cash, PDF, result CSV, full copy, evidence, guide download, and mobile layout. Recorded four live questions.",
);
