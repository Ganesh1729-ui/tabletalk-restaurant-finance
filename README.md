# TableTalk

Restaurant finance, in conversation. Ask a question, get a fresh answer from the supplied Excel file, inspect its exact source rows, and download a PDF. Connect the same engine to Telegram for text and voice notes.

![TableTalk](docs/welcome.png)

**[Watch the screen recording](https://ganesh1729-ui.github.io/tabletalk-restaurant-finance/)** · **[Deployment and manual steps](DEPLOYMENT.md)** · **[Verification evidence](docs/verification.json)**

## Run locally

Requires Node.js 24. Python 3 is only needed to regenerate the independent test controls.

```sh
npm ci
cp .env.example .env
npm run dev
```

On Windows, use `Copy-Item .env.example .env` instead of `cp`. If `.env` already exists, keep it. Open **http://localhost:3000**. The included workbook is loaded at startup. Text questions work without API credentials.

For a production build: `npm run build` then `npm start`. Docker and a Render blueprint are included. See [DEPLOYMENT.md](DEPLOYMENT.md) for environment variables, Telegram, hosting, persistent history, and submission steps.

## What works

- Natural-language web chat and Telegram text/voice messages, with follow-up context.
- Zomato/Swiggy receipts, deductions, settlement reconciliation, bank matching, and outlet comparisons.
- Outstanding vendors, partial payments, overdue balances, individual vendor invoices, and pay-vendors cash scenarios.
- Outlet and channel sales, prior-month comparisons, purchases, catering receivables, cash/UPI exceptions, and bank movements.
- Exact Excel row evidence, CSV export, on-demand PDFs, saved answers, persistent conversation history, and mobile layouts.
- Explicit refusal when the source cannot establish an answer, including profit or out-of-period data.

## Approach

The backend reads all 13 worksheets with ExcelJS, using typed values and cached formula results. A targeted OOXML cache reader preserves genuine cached zeros that ExcelJS omits. Raw rows remain unchanged and retain their original worksheet and Excel row numbers.

A validated query plan selects a fixed set of ledger operations. Gemini **`gemini-3.5-flash-lite`** interprets questions; Groq **`openai/gpt-oss-120b`** and **`openrouter/free`** provide fallbacks. Provider failure falls back to the local parser. A model never generates or executes SQL, code, or financial arithmetic. Only the question, query schema, outlet names, and prior plan are sent to the text model, not the workbook's financial rows. Voice uploads go to Groq Whisper, with Gemini as a fallback. Keys stay on the server.

Calculations run on demand in TypeScript using **integer paise**, with Indian currency formatting at presentation time. SQLite stores conversations and answer snapshots under the ignored `runtime/` directory. React/Vite provides the interface; Express serves the API and frontend; PDFKit creates downloadable documents.

## How numbers are checked

```sh
npm test
npm run verify
npm run build
# Optional live provider and voice tests (requires .env and an audio fixture)
npm run check:providers
# Browser tests, with the server running:
npx playwright install chromium
npm run test:browser
```

There are 36 startup controls: all 24 outlet-month sales totals against the workbook Summary, overall sales, purchase totals, vendor outstanding, bank closing/roll-forward, per-row arithmetic, settlement-period POS totals, unique keys, and exact UTR bank matches.

`scripts/reference.py` separately reads the original XLSX ZIP/XML using Python's standard library and `Decimal`. Its checked-in control fixture covers every outlet/month/channel, both aggregators by payout month and outlet, every billed vendor, overdue balances, catering receivables, and closing cash. Tests compare the application to those independent controls. Regenerate with `python scripts/reference.py` when intentionally replacing the source; do not update expected values merely to make a failing test pass.

Examples from this workbook:

| Question | Verified answer |
| --- | --- |
| Zomato paid in October | ₹23,00,066.65 |
| Expected for the same payout-date cohort | ₹24,20,192.77 |
| October Zomato POS net sales | ₹28,83,611.00 |
| Unreceived/short for that cohort | ₹1,20,126.12 |
| Largest unresolved October Zomato gap | Whitefield, ₹64,964.27 |
| Vendor outstanding | ₹42,11,215.50 across 41 vendors |
| Overdue as of 30 November | ₹18,60,082.70 across 31 vendors |
| Bank cash after paying those overdue balances | ₹1,73,04,949.25 |
| Best November outlet by net sales | Koramangala, ₹24,01,319.00 |

## Assumptions and messy data

1. The source is a **30 November 2026 snapshot**, covering September–November. “Last month” means November relative to the assignment's December reference date. It is deliberately pinned for reproducible evaluation.
2. “Paid in October” means **payout date in October**. Calendar-month POS sales are displayed separately. Weekly sales periods cross month boundaries; sales minus cash is not automatically missing money. Reconciliation uses each settlement's complete period and subtracts commission, GST on commission, penalties, ads, and TDS.
3. Vendor outstanding = invoice total including GST minus amount paid. Part-paid invoices count. A due date **before** 30 November is overdue; a bill due that day is not. Paid amounts are snapshot totals, so earlier historical payables cannot be reconstructed reliably.
4. Vendor IDs resolve 49 bill-name variations. Mixed invoice dates (40 rows) are parsed explicitly using day-first numeric formats and named months. Similar vendor names are never merged by guessing.
5. Blank payout receipts mean no cash received in the snapshot; future scheduled payouts are not classified as overdue. Missing GSTINs (26 bills) and missing payment references (10 paid bills) remain visible.
6. The bank's Ref no differs from the aggregator UTR. All 190 received settlements match the **full UTR in the narration**, with one bank credit of the same amount and date.
7. “Best” means net sales before GST, not profitability. Catering is already included in Daily sales and is not added twice. Central Kitchen and Staff Canteen remain separate purchasing locations.
8. Cash scenarios subtract selected vendor balances from the closing operating bank account, assume no other movements, and do not execute payments. Bank cash excludes outlet cash in hand.

## AI tools used

Built with **OpenAI Codex** for workbook inspection, architecture, frontend/backend implementation, independent control extraction, and test development. Playwright runs repeatable UI checks and records the live application; the built-in browser is used for additional manual-style validation. Runtime AI is limited to query interpretation and speech transcription. All financial figures come from deterministic workbook calculations.

The video is an automated screen recording of five real questions sent through the running application, including evidence drill-down and a follow-up. It is not a prerecorded-answer mockup.

## Scope

This is a single-company assignment application. The source pack explicitly contains dummy data. The workbook is included for reproducible verification. Optional shared-key protection and a Telegram chat allowlist are implemented; production use with real customer data needs per-user authorization and tenant isolation. API free quotas and hosting availability are provider-dependent. No live bot is claimed until a Telegram token and allowlist have been configured and verified.
