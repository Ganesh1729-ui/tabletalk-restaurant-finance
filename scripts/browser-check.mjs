import { chromium } from "@playwright/test";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
await fs.mkdir("docs", { recursive: true });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  acceptDownloads: true,
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(process.env.TEST_URL || "http://localhost:3000");
await page
  .getByRole("heading", { name: "Ask about your restaurant’s numbers." })
  .waitFor();
await page.screenshot({ path: "docs/welcome.png", fullPage: true });
await page.getByRole("button", { name: "Sales & growth", exact: true }).click();
assert.equal(await page.locator(".question-card").count(), 1);
await page.getByRole("button", { name: "All questions", exact: true }).click();
assert.equal(await page.locator(".question-card").count(), 4);
await page.getByRole("button", { name: /Did Zomato pay us/ }).click();
await page.locator(".answer-card").waitFor();
await page.getByText("₹23,00,066.65", { exact: true }).waitFor();
assert.match(
  await page.locator(".answer-summary").innerText(),
  /Bank credits match/,
);
await page.getByRole("button", { name: /What about Swiggy/ }).click();
await page.locator(".answer-card").nth(1).waitFor();
assert.match(
  await page.locator(".answer-card").nth(1).innerText(),
  /Swiggy payouts/,
);
assert.match(
  await page.locator(".answer-card").nth(1).innerText(),
  /October 2026/,
);
await page
  .locator(".answer-card")
  .first()
  .getByRole("button", { name: "Save answer", exact: true })
  .click();
assert.match(await page.locator(".toast").innerText(), /saved/);
await page
  .locator(".answer-card")
  .first()
  .getByRole("button", { name: "View sources", exact: false })
  .click();
await page.locator(".raw-table-wrap tbody tr").first().waitFor();
assert.ok((await page.locator(".evidence-tabs button").count()) >= 3);
await page.getByRole("button", { name: "Close sources", exact: true }).click();
const pdfEvent = page.waitForEvent("download");
await page
  .locator(".answer-card")
  .first()
  .getByRole("button", { name: "Download PDF", exact: true })
  .click();
const pdf = await pdfEvent;
await pdf.saveAs("docs/sample-answer.pdf");
assert.equal(
  (await fs.readFile("docs/sample-answer.pdf")).subarray(0, 5).toString(),
  "%PDF-",
);
await page
  .getByRole("button", { name: "Data sources", exact: false })
  .first()
  .click();
await page.getByRole("heading", { name: "Workbook and sources" }).waitFor();
await page
  .getByRole("button", { name: "Validation checks", exact: true })
  .click();
assert.equal(await page.getByText("Review needed", { exact: true }).count(), 0);
assert.equal(await page.getByText("Passed", { exact: true }).count(), 36);
await page.getByRole("button", { name: "Saved answers", exact: false }).click();
await page.locator(".saved-view .answer-card").waitFor();
await page
  .getByRole("button", { name: "New conversation", exact: false })
  .click();
await page
  .getByRole("textbox", { name: "Ask a question", exact: true })
  .fill("Which outlet did best last month?");
await page.getByRole("button", { name: "Send question", exact: true }).click();
await page.locator(".answer-card").waitFor();
await page.getByText("₹24,01,319.00", { exact: true }).waitFor();
await page.screenshot({ path: "docs/answer.png", fullPage: true });
await page.setViewportSize({ width: 390, height: 844 });
await page
  .getByRole("button", { name: "Open navigation", exact: true })
  .click();
await page
  .getByRole("button", { name: "New conversation", exact: false })
  .click();
await page
  .getByRole("heading", { name: "Ask about your restaurant’s numbers." })
  .waitFor();
await page.waitForTimeout(300);
await page.screenshot({ path: "docs/mobile.png", fullPage: true });
assert.equal(
  await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
  false,
);
await page.getByRole("button", { name: /Who do we owe/ }).click();
await page.locator(".answer-card").waitFor();
await page.getByText("₹42,11,215.50", { exact: true }).waitFor();
assert.equal(
  await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
  false,
);
await page.screenshot({ path: "docs/mobile-answer.png", fullPage: true });
assert.deepEqual(errors, []);
console.log(
  "PASS: questions, follow-up memory, saved answers, exact source rows, PDF download, validation, desktop and mobile layouts; no browser errors.",
);
await browser.close();
