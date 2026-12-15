import { chromium } from "@playwright/test";
import fs from "node:fs/promises";
await fs.mkdir("runtime/video", { recursive: true });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 960 },
  recordVideo: { dir: "runtime/video", size: { width: 1440, height: 960 } },
});
const page = await context.newPage();
await page.goto(process.env.DEMO_URL || "http://localhost:3000");
await page.locator(".question-card").first().waitFor();
await page.waitForTimeout(1600);
const prompts = [
  "How much did Zomato pay us in October, and does it match our sales?",
  "Which vendors haven’t we paid, and how much do we owe them?",
  "Which outlet did best last month?",
  "Compare Zomato payouts to sales for each outlet in October. Which gap is biggest?",
  "Which vendors are overdue, and what happens to cash if we pay them all this week?",
  "Plan overdue vendor payments but keep ₹180 lakh in bank",
];
for (let i = 0; i < prompts.length; i++) {
  if (i) {
    await page
      .getByRole("button", { name: "New conversation", exact: false })
      .click();
    await page.waitForTimeout(500);
  }
  const input = page.getByRole("textbox", {
    name: "Ask a question",
    exact: true,
  });
  await input.click();
  await input.pressSequentially(prompts[i], { delay: 28 });
  await page.waitForTimeout(350);
  await page
    .getByRole("button", { name: "Send question", exact: true })
    .click();
  await page.locator(".answer-card").waitFor();
  await page.locator(".answer-card").scrollIntoViewIfNeeded();
  await page.waitForTimeout(2400);
  if (i === 0) {
    await page
      .getByRole("button", {
        name: "How this was calculated & what to know",
        exact: false,
      })
      .click();
    await page.locator(".method-notes").scrollIntoViewIfNeeded();
    await page.waitForTimeout(2500);
    await page
      .getByRole("button", { name: "View sources", exact: false })
      .click();
    await page.locator(".raw-table-wrap tbody tr").first().waitFor();
    await page.waitForTimeout(1800);
    await page
      .getByRole("button", { name: "Close sources", exact: true })
      .click();
  }
  if (i === 2) {
    await page.locator(".answer-chart").scrollIntoViewIfNeeded();
    await page.waitForTimeout(2000);
  }
  if (i === 4) {
    await page
      .getByRole("button", {
        name: "How this was calculated & what to know",
        exact: false,
      })
      .click();
    await page.locator(".method-notes").scrollIntoViewIfNeeded();
    await page.waitForTimeout(2200);
  }
}
const follow = page.getByRole("button", {
  name: "Show bank balance",
  exact: true,
});
await follow.click();
await page.locator(".answer-card").nth(1).waitFor();
await page.locator(".answer-card").nth(1).scrollIntoViewIfNeeded();
await page.waitForTimeout(2000);
const video = page.video();
await page.close();
await context.close();
await fs.copyFile(await video.path(), "docs/demo.webm");
await browser.close();
console.log(
  "Recorded docs/demo.webm: six real questions, evidence drill-down, cash-buffer planning, and a follow-up.",
);
