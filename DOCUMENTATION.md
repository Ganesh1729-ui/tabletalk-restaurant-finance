# TableTalk — project documentation

This is the single guide for using, testing, deploying, and submitting the project. The README is a short project introduction. Test JSON, screenshots, PDFs, and recordings in `docs/` are evidence files.

## Links

- [Live website](https://tabletalk-finance.vercel.app)
- [Public source repository](https://github.com/Ganesh1729-ui/tabletalk-restaurant-finance)
- [Public recording viewer](https://ganesh1729-ui.github.io/tabletalk-restaurant-finance/)
- [Original Google Sheet](https://docs.google.com/spreadsheets/d/17kQmGAKML2g-cF11Wo2IU6lMLb4tf30anKvZeFzTJ9I/edit)
- [Download this guide from the website](https://tabletalk-finance.vercel.app/documentation.md)

## Submission email

Replace the recipient address and your name, then send this email before the organizer's deadline. Attach this document if requested.

```text
To: [Recipient email address]
Subject: Restaurant Finance Assistant Assignment Submission — TableTalk

Dear Evaluation Team,

I am submitting TableTalk for the restaurant finance assistant assignment.

Screen recording:
https://ganesh1729-ui.github.io/tabletalk-restaurant-finance/

Public GitHub repository:
https://github.com/Ganesh1729-ui/tabletalk-restaurant-finance

Live website:
https://tabletalk-finance.vercel.app/

Documentation:
https://tabletalk-finance.vercel.app/documentation.md

The website reads the supplied workbook or an uploaded Excel file and calculates answers when a question is asked. It supports text and voice notes, follow-up questions, source-row evidence, and PDF/CSV exports. The recording demonstrates multiple questions and changing the uploaded data.

The repository explains the approach, assumptions, and checks against independent workbook calculations. I used OpenAI Codex to help with implementation and testing. Financial amounts are calculated from source rows by the application.

A Telegram adapter is included; activating a live bot requires its token and allowed chat IDs, as documented.

Thank you for reviewing my submission.

Best regards,
[Your name]
```

## What works

Ask a question in the website by typing or uploading a voice note. A microphone button records when browser permission is granted. The server reads the selected Excel file, creates a query plan, calculates the answer, and returns source rows. You can save or copy the answer, download a PDF, download the result tables as CSV, or export the original evidence as CSV. These downloads have different purposes: result CSV contains the computed tables in rupees; evidence CSV contains the original Excel fields and row numbers.

The supplied restaurant workbook is loaded by default. **Upload Excel** selects another workbook for your browser. The active filename appears beside the question box. Switching files starts a separate conversation. Data sources lets you inspect sheets, checks, and import notes. **Use original restaurant data** switches back.

A Telegram adapter accepts text and voice notes, remembers follow-ups, and sends PDF replies. It needs a real Telegram bot token and an allowed-chat list. Those credentials have not been supplied, so a live Telegram bot is not claimed. Its current data source is the configured original workbook, not a website visitor's private upload. There is no live telephone-call service.

## Try the original restaurant data

The supplied file is a downloaded snapshot covering September–November 2026, with eight Bengaluru outlets. It is not a live Google Sheets connection.

| Question | Checked result |
| --- | --- |
| How much did Zomato pay us in October, and does it match our sales? | Recorded receipts ₹23,00,066.65; expected ₹24,20,192.77; short/unreceived ₹1,20,126.12; calendar POS net sales ₹28,83,611. Bank credits match recorded receipts by UTR. |
| Which vendors haven't we paid, and how much do we owe them? | ₹42,11,215.50 across 41 vendors and 68 unpaid/part-paid invoices. |
| Which outlet did best last month? | Koramangala, November net sales ₹24,01,319. |
| Compare Zomato payouts to sales for each outlet in October. Which gap is biggest? | Whitefield: calendar sales less receipts ₹1,28,473.27; expected less received settlement amount ₹64,964.27. These are different comparisons. |
| Which vendors are overdue, and what happens to cash if we pay them all this week? | Overdue ₹18,60,082.70 across 31 vendors; snapshot bank cash after payment ₹1,73,04,949.25. |
| Rank outlets by Zomato net sales growth from October to November, worst growth first. | HSR Layout first at −9.23%, followed by Koramangala −8.77% and Jayanagar −8.35%. The sort uses percentage growth, not sales value. |
| List the 5 oldest unpaid purchase invoices, with invoice ID, vendor, due date, balance and days overdue. | Returns individual invoices ordered by due date, rather than vendor totals. |
| For each vendor category, show first and last due dates of unpaid invoices, invoice count and outstanding balance. | Returns actual date minima/maxima, including future due dates for unpaid bills. |
| Show November net sales for Indiranagar and Whitefield by channel, with orders and average order value. | Includes all five recorded channels for both outlets, including catering. Average order value is total sales divided by total orders. |
| How much petty cash did Whitefield spend in November, and how much had no bill? | ₹3,380 total; ₹1,640 without bills, including BLR04 alias rows. |

Follow up with “What about Swiggy?” or “And the previous month?” The original snapshot defines “last month” as November 2026. For uploads it means the latest recorded month. Explicit months and years take precedence. Questions about profit or historical vendor balances that cannot be reconstructed are declined with the missing requirements.

## New sample: year-end, refunds, and incomplete data

Download [restaurant-year-end-sample.xlsx](https://tabletalk-finance.vercel.app/samples/restaurant-year-end-sample.xlsx), then upload it. It has Sales, Invoices, and Bank sheets, two new outlets, December 2026 and January 2027, rupee text, accounting-style negatives, refunds with zero orders, a missing recorded invoice balance, and two bank entries on the final day. All money is INR. These are deliberately created test records, not real business transactions.

Ask these in order:

1. **Rank outlets by net sales growth from December 2026 to January 2027, excluding catering, worst growth first.**
2. **Show January 2027 net sales and orders by channel, and average order value. Include refunds, exclude catering.**
3. **Show monthly net sales by outlet for December 2026 and January 2027, excluding catering.**
4. **Which vendors are overdue and what bank cash remains if we pay their recorded Balance due?**
5. **Use Invoice total minus Amount paid to calculate outstanding for each invoice. Which vendors are overdue, and how much bank cash remains after paying all overdue balances?**

Expected figures:

| Measure | Result |
| --- | --- |
| Harbour December sales, excluding catering | ₹15,000.30 |
| Harbour January sales, excluding catering | ₹17,000.45; growth +13.334067% |
| Market December sales | ₹12,000.00 |
| Market January sales | ₹11,500.00; growth −4.166667% |
| January net sales excluding catering, including refunds | ₹28,500.45 |
| January Direct sales / orders / average | ₹21,000.30 / 21 / ₹1,000.01 |
| January Zomato sales / orders / average | ₹9,000.40 / 9 / ₹1,000.04 |
| Refund sales / orders / average | −₹1,500.25 / 0 / unavailable |
| Latest bank balance | ₹25,000.00, from the last row on 31 January |
| Known overdue recorded balances | ₹6,000.65; ST-6 has an unavailable recorded balance, so a complete cash-after-payment figure is unavailable |
| Overdue after explicitly deriving total minus paid | ₹7,100.65; ST-6 contributes ₹1,100 |
| Bank cash after paying those calculated overdue balances | ₹17,899.35 |

Invoice ST-3 is due on the cutoff date and is not overdue. ST-4 is not yet due. ST-5 is already paid. A missing value is not silently turned into zero. Unknown numeric filter values are excluded from known totals, flagged, and retained in the evidence. Cross-section cash calculations cannot use incomplete totals or the first row of an unrestricted detail list.

## Prove that changing Excel changes the answer

The [basic sample](https://tabletalk-finance.vercel.app/samples/restaurant-finance-sample.xlsx) and [changed version](https://tabletalk-finance.vercel.app/samples/restaurant-finance-changed.xlsx) differ only in **Sales!E13**, from 100000 to 400000.

Upload the basic sample and ask **Rank the top 3 outlets by November net sales excluding catering and compare with October.** North leads at ₹3,50,000, +75%; East is ₹2,40,000, −20%; South is ₹1,80,000, +20%. Total is ₹7,70,000.

Upload the changed version and repeat the same question. East leads at ₹5,40,000, +80%; total becomes ₹10,70,000. This check is automated and was also performed in the built-in browser. The public default workbook remains unchanged.

## Supported analysis and file requirements

- Filters, grouping, detail rows, sums, counts, distinct counts, averages, medians, date minima/maxima, rankings, weighted average order values, period comparisons, month/year/weekday grouping, and safe arithmetic are supported. Up to five result sections can answer separate parts of a question. Joins must target a unique ID; duplicate joins are rejected to prevent double counting.
- Cross-sheet arithmetic combines aggregate totals or an explicitly selected single detail row, such as the latest bank balance. It does not sum running balances or use one invoice as the whole liability.
- One table per visible sheet, with unique headers within the first 20 populated rows. Clear headers help interpretation. Unsupported operations or ambiguous layouts can require clarification. This is not a promise to answer every possible financial question.
- XLSX only: up to 2 MB, 20 data sheets, 80 columns per sheet, 20,000 rows per sheet, and 150,000 populated cells. Oversized expanded ZIP content is rejected.
- Formula cells need cached results. Recalculate in Excel before uploading if the importer flags unavailable formula values. Invalid dates become unavailable and are flagged.
- Numeric values remain typed. Common INR/Rs/₹ text, commas, parentheses for negatives, and Unicode minus signs are parsed for calculation; evidence preserves the original cell contents.
- The upload cutoff is the latest valid non-due date. If none exists, an explicit note explains that the UTC upload date is used for ageing; it is not evidence of a transaction period.
- Currency is INR. The project has no foreign-exchange conversion, live bank connection, or payment execution. Forecasting needs assumptions not supplied in the original workbook.

## Approach and number checks

React/Vite provides the UI and Express provides the API. ExcelJS and an OOXML cache reader load the original workbook. A bounded ZIP/XML reader loads uploads, supporting namespace prefixes, shared strings, dates, and cached formulas. The spreadsheet files remain unchanged.

Common questions use deterministic query parsing. Flexible questions use an AI provider to produce a constrained JSON plan. Zod validates it; the engine validates fields, joins, result fields, and operations. Scope checks reject unsolicited outlet/channel exclusions and missing average-order-value calculations. No model-provided SQL or JavaScript is executed. The model does not supply financial totals.

Original domain reports use integer paise. Flexible analysis uses Decimal arithmetic, rounded to paise for display. Input amounts and filter thresholds are rupees. API result-table money is integer paise; percentages are percentage points. Decimal rate fields such as GST rate (0.18) retain their raw factor for calculations and display as 18% when returned as a rate. Source evidence stays in the workbook's original units. Average order value is sum(sales)/sum(orders), not an average of daily averages. A zero denominator yields unavailable.

There are 36 original-workbook reconciliation controls. `scripts/reference.py` independently reads ZIP/XML with Python Decimal; tests compare source totals, payout cohorts, vendor balances, overdue boundaries, and additional analytical results against it. Uploaded files have import checks, not an automatic certification of their bookkeeping.

Automated coverage also checks changed-cell results, cross-year periods, dates, negative amounts, incomplete inputs, unique-ID joins, stale/tampered receipts, result CSV safety, PDFs, follow-ups, and desktop/mobile layouts. Machine-readable evidence is in `docs/verification.json`, `docs/upload-tests.json`, and the analytical test results. Test counts are printed by the commands below to avoid an outdated duplicated count in documentation.

## Run and test locally

Use Node.js 24. Python is needed only to regenerate the independent reference controls.

```powershell
npm ci
# First setup only; keep an existing .env:
Copy-Item .env.example .env
npm run dev
```

Open http://localhost:3000. For a production build use `npm run build`, then `npm start`. Common original and analytical queries work without model keys; flexible interpretation and transcription need an available provider.

```powershell
python scripts/reference.py
npm test
npm run verify
npm run build
npm run check:secrets
# Against a running server:
npm run test:http
npm run test:uploads
npm run test:browser
npm run test:upload-browser
npm run test:advanced
npm run test:advanced-browser
```

Browser tests require Chromium: `npx playwright install chromium`. To test production:

```powershell
$env:TEST_URL='https://tabletalk-finance.vercel.app'
npm run test:http
npm run test:uploads
npm run test:advanced
npm run test:advanced-browser
```

## Deploy to Vercel

The website and real API are deployed with Vercel CLI. The stable URL is public; long deployment preview URLs may require a Vercel login.

```powershell
npm ci
npm test
npm run build
vercel whoami
# Only if not already linked:
vercel link --yes --project tabletalk-finance
vercel deploy --prod --yes
```

`.vercel/` is ignored local machine configuration. Use `vercel login` if authentication expires. `vercel.json` builds to `dist/`, routes `/api/*` to Express, and bundles the original workbook, server TypeScript, and PDF font data. The documentation file is emitted as `/documentation.md` during the build.

### Environment variables

Keys are stored in ignored `.env` locally and hidden production variables. Never use `VITE_*` for secrets.

| Variable | Purpose / configured default |
| --- | --- |
| GEMINI_API_KEY / GEMINI_MODEL | First flexible-planning provider / gemini-3.5-flash-lite |
| GROQ_API_KEY / GROQ_MODEL | Planning fallback / openai/gpt-oss-120b |
| GROQ_TRANSCRIPTION_MODEL | whisper-large-v3-turbo |
| OPENROUTER_API_KEY / OPENROUTER_MODEL | Free-model fallback / openrouter/free |
| ANSWER_SIGNING_KEY | Stable random secret for calculation receipts and workbook tokens |
| AI_PROVIDER | auto; local disables remote planning |
| AI_DAILY_REQUEST_LIMIT | Per-process request cap; default 100 |
| APP_ACCESS_KEY | Optional shared workspace key; the public dummy demo leaves it empty |
| DATA_FILE | Optional local workbook path; otherwise the bundled original |
| TELEGRAM_BOT_TOKEN / TELEGRAM_ALLOWED_CHAT_IDS | Required to run a private bot |
| TELEGRAM_BOT_USERNAME | Optional bot username for the UI link |
| RUN_TELEGRAM_WITH_WEB | true starts the polling adapter with an always-on Node server |

Update production keys in Vercel → Project → Settings → Environment Variables, then redeploy. On this Windows machine `node scripts/configure-vercel.mjs` uploads the required variables from `.env` without printing values. Elsewhere use `vercel env add NAME production` or set `VERCEL_CLI_PATH` for that script.

The latest completed provider check recorded working Groq and OpenRouter responses, and unavailable Gemini access for the supplied account. Provider availability and quotas change. Models are restricted to the configured free-tier eligible options; OpenRouter must use the free router or a `:free` model. Paid account settings remain the account owner's responsibility. Keys are not rotated to bypass quotas. Flexible planning has a shared 35-second deadline across provider fallbacks and repair attempts, within Vercel's function duration.

### Storage on Vercel

Vercel has no durable local SQLite file. A signed answer receipt contains the question, validated plan, workbook hash, and metadata; another function instance can recompute its PDF or evidence. Tampering and changed source hashes are rejected.

Uploads are stored in browser IndexedDB as a signed workbook token and sent in request bodies for queries/exports. A small server cache avoids repeated parsing. No paid object store or database is needed for this prototype. The token is not encryption, a permanent backup, or a public sharing link. Keep the signing key stable; rotating it invalidates saved receipts and upload tokens.

The same browser keeps up to 20 conversations and 25 answers per conversation, separated by file hash. Local development also supports SQLite. Clearing browser storage removes that device's uploads/history; upload again on another device. This is a dummy-data assignment prototype, not complete multi-company authentication or tenant access control.

## Manual steps: Telegram and submission

1. Create a bot through [@BotFather](https://t.me/BotFather) with `/newbot`.
2. Add its token as `TELEGRAM_BOT_TOKEN` in the ignored `.env`; a model API key cannot be used here.
3. Open the bot and send `/start`.
4. Run `npm run telegram:setup` to obtain the username and chat ID without displaying the token.
5. Set `TELEGRAM_ALLOWED_CHAT_IDS` and optionally `TELEGRAM_BOT_USERNAME`.
6. Run `npm run telegram` on your laptop or an always-on host. Do not run multiple pollers for the same bot. Try text, a voice note, a follow-up, and `/pdf`; `/new` resets context.

The polling process cannot run continuously inside a Vercel request. Docker and `render.yaml` are optional always-on alternatives; `RUN_TELEGRAM_WITH_WEB=true` starts it alongside the web process there. The website remains hosted on Vercel.

Voice-file transcription is tested; a physical microphone needs browser permission and your audio device. Vercel voice uploads are limited to 3 MB; use a short recording.

The recording viewer is public. `docs/demo-year-end.webm` shows four new questions, including incomplete-data handling and the derived cash scenario. Its videos show automated browser interaction with actual live API responses, not prerecorded answers inside the product. If an evaluator specifically requires Loom, unlisted YouTube, or Google Drive, upload the recording there and enable anyone-with-link viewing. Submit the live website, public repository, recording URL, and a real bot URL after configuring it.

## Assumptions and limitations

- “Best outlet” means net sales before GST, not profit. Catering is already included in Daily sales and is not added twice. Purchases are not automatically cost of goods sold; inventory and complete operating costs are missing for profit.
- Original vendor paid amounts are a 30 November snapshot. Earlier outstanding cannot be reconstructed from incomplete payment dates. Part-paid bills count; due today is not overdue.
- Original payout-month totals use payout date; calendar sales and weekly settlement cohorts are different bases. Expected less recorded receipts is the settlement shortfall, not proof of fraud or leakage. Blank payout receipts count as zero **recorded** receipts only under that explicit policy.
- Vendor IDs and outlet aliases resolve messy names where the source provides those mappings. Evidence retains original row numbers and values. Mixed numeric-text dates are parsed day-first where applicable.
- Cash scenarios assume no new receipts or other expenses. They do not execute payments. The original cash-buffer planner selects complete invoice balances by oldest due date, skipping invoices that do not fit; it does not claim an optimal plan.
- All-blank or invalid unknown liabilities cannot produce a complete cash forecast. A zero denominator is unavailable; a missing number is not silently a valid zero. Unrecognized requests return a clarification or limitation, not a guessed answer.

## AI coding disclosure

OpenAI Codex helped implement the application, inspect the supplied workbook, create sample data, improve the UI, and write tests. Artifact Tool authored the new sample workbook. Python Decimal controls, TypeScript tests, Playwright, and the built-in browser were used for verification. I am not claiming the project was written entirely by hand. The implementation is intentionally a small, readable student project with explicit limitations.
