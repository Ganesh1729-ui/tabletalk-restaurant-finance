# TableTalk — restaurant finance assignment

**[Try the working website](https://tabletalk-finance.vercel.app)** · [Watch the demo](https://ganesh1729-ui.github.io/tabletalk-restaurant-finance/) · [Upload your Excel / manual guide](USER_GUIDE.md) · [Setup and deployment](DEPLOYMENT.md) · [Test results](TEST_REPORT.md)

I built TableTalk for the restaurant finance assignment. The idea is simple: ask about the business instead of opening several spreadsheets. The website reads the supplied Excel workbook, works out the answer when a question arrives, and shows which rows it used.

![TableTalk](docs/welcome.png)

## Try these

- How much did Zomato pay us in October, and does it match our sales?
- Which vendors haven't we paid, and how much do we owe them?
- Which outlet did best last month?
- Compare Zomato payouts to sales for each outlet in October. Which gap is biggest?
- Plan overdue vendor payments but keep ₹180 lakh in bank.
- Follow up with “What about Swiggy?” or “And the previous month?”

Questions are processed by a real backend on Vercel. This is not a static page or a prerecorded answer demo.

## Upload a different workbook

Click **Upload Excel** on the website. Try [the sample](public/samples/restaurant-finance-sample.xlsx), then [the changed version](public/samples/restaurant-finance-changed.xlsx). Ask “Rank the top 3 outlets by November net sales excluding catering and compare with October.” North leads at ₹3.50 lakh in the first file; East leads at ₹5.40 lakh in the changed file. Only Sales!E13 changes. [The guide](USER_GUIDE.md) includes exact expected results for rankings, overdue filters, average order value, follow-ups, and cash scenarios.

Each imported workbook has its own schema, hash, source rows, and conversation history. Uploads are browser-scoped and do not replace the public default dataset. Flexible queries support multiple result sections, safe unique-ID joins, decimal arithmetic, and cross-sheet calculations. Common operators have a local parser; unfamiliar requests use the model to produce a validated plan. No SQL or code from a model is executed.

## What I added

**Cash-buffer payment planner.** After a vendor answer, enter a minimum bank balance. The app works out which complete unpaid invoice balances fit. It considers oldest due dates first, skips a bill if it cannot fit, and clearly states the rule. It does not execute payments or claim to find an optimal plan.

**Calculation receipts.** Every new answer has a small signed ticket containing the question, query plan, and workbook hash. The server can rebuild its evidence or PDF even after a serverless instance restarts. Changing the ticket fails verification; replacing the workbook makes the old ticket stale.

**Check the answer yourself.** Open exact Excel rows, download source evidence as CSV, or export the answer as a PDF. The app also explains mixed dates, vendor aliases, blank receipts, missing GSTINs, and bank-reference differences.

The website remembers conversations in the same browser, supports saved answers and voice-note uploads, and works on mobile. A Telegram adapter is included; connecting an actual bot needs your BotFather token and allowed chat IDs.

## How it works

React/Vite is the frontend. Express is the API. ExcelJS and an OOXML cache reader load the original workbook. Uploaded XLSX files use a bounded ZIP/XML reader that supports namespace prefixes, shared strings, dates, and cached formulas. Flexible questions try Gemini 3.5 Flash-Lite, then Groq GPT-OSS 120B and OpenRouter's free router. Gemini was unavailable in the latest quota check; real analytical requests succeeded through Groq. Groq Whisper transcribes voice notes.

The models choose a validated query plan. **They do not calculate the financial amounts.** TypeScript calculates from raw source rows using integer paise for the domain reports and Decimal arithmetic for flexible analysis, rounded to paise for display. Unknown or unsupported requests get an explanation instead of an invented number. The question, schema, categorical values such as outlet/channel names, and prior plan go to the text model. Numeric transaction rows are calculated on the backend.

Vercel serves the website and API. Browser storage keeps the last 20 conversations, up to 25 answers each, on that device. Local development also supports SQLite. There is no paid database dependency.

## How I checked the numbers

```sh
npm test
npm run verify
npm run build
npm run test:http
npm run test:uploads
# With a running server:
npm run test:browser
```

There are **46 tests** and **36 workbook reconciliation controls**. The independent reference script, `scripts/reference.py`, reads XLSX ZIP/XML directly with Python Decimal. Tests compare the app against its outlet/month/channel totals, aggregator receipts, vendor dues, overdue balances, and bank cash. Other tests check receipt tampering, changed source files, cash-buffer boundaries, follow-up context, and PDFs.

| Check | Result from this workbook |
| --- | --- |
| Zomato received in October | ₹23,00,066.65 |
| Expected for those same settlements | ₹24,20,192.77 |
| October Zomato POS net sales | ₹28,83,611.00 |
| Unreceived/short settlement amount | ₹1,20,126.12 |
| Vendor outstanding | ₹42,11,215.50 across 41 vendors |
| Overdue at 30 November | ₹18,60,082.70 across 31 vendors |
| Best November outlet by net sales | Koramangala, ₹24,01,319.00 |

## Assumptions

- Source: the included dummy workbook, **1 September–30 November 2026**. It is a downloaded snapshot, not a live Google Sheets connection. “Last month” is pinned to November for this December assignment.
- “Paid in October” uses payout date. Calendar-month sales are shown separately because weekly settlements cross months. Missing cash is checked against expected payout after the listed deductions, not simply sales minus receipts.
- Vendor outstanding is invoice total including GST minus paid amount. Part-paid bills count. Due dates before 30 November are overdue; bills due that day are not.
- Vendor IDs resolve bill-name variations. Numeric text dates are parsed day-first. Full UTRs inside bank narration match the 190 received settlements.
- “Best” means net sales before GST, not profit. Catering is already in Daily sales and is not counted twice. Central Kitchen and Staff Canteen remain separate purchasing locations.
- Cash scenarios use closing bank cash and assume no new receipts or expenses. They are scenarios from the snapshot, not current-week forecasts.

## Run locally

Requires Node.js 24. Python is only needed to regenerate independent controls.

```sh
npm ci
cp .env.example .env
npm run dev
```

On Windows use `Copy-Item .env.example .env`. Keep an existing `.env`. Open http://localhost:3000. Common original-workbook questions and common analytical operators work without AI keys. Flexible interpretation and voice transcription need an available configured provider. Production: `npm run build`, then `npm start`.

## AI tools and limits

OpenAI Codex helped with the implementation, workbook inspection, UI, and tests. Playwright and the built-in browser were used to check the app. The code and this explanation should be read with that disclosure; I am not claiming it was all handwritten.

This is a student assignment using one dummy company. It has no real payment execution, multi-company login, or live phone-call service. Excel uploads are a file-specific workspace, not a complete multi-tenant security system. Telegram needs manual bot setup. The public demo uses free-tier eligible models; quotas and availability depend on the provider account. Keys are server-side environment variables and are not committed.
