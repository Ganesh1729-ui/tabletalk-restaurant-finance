# TableTalk — restaurant finance assistant

[Live website](https://tabletalk-finance.vercel.app) · [Documentation](DOCUMENTATION.md) · [Recording](https://ganesh1729-ui.github.io/tabletalk-restaurant-finance/)

A student project for asking questions about restaurant finances through a website or the included Telegram adapter. Upload Excel, ask by text or voice note, and receive an answer calculated from the selected file with source rows, PDF, result CSV, and evidence CSV. Telegram needs the bot credentials described in the documentation.

React/Vite + Express read the workbook. Common queries use a local parser; flexible questions become validated JSON plans through configured Gemini/Groq/OpenRouter providers. TypeScript calculates the amounts using integer paise or Decimal arithmetic. Models do not supply the financial totals or execute SQL/code.

The original workbook has 36 reconciliation controls. Independent Python ZIP/XML + Decimal extraction checks source totals; tests cover payouts, dues, periods, query scope, missing inputs, uploads, changed-cell results, receipts, and exports. Run `npm ci`, `npm test`, `npm run verify`, then `npm run dev`. Setup, deployment, exact sample questions, assumptions, test commands, and remaining manual work are all in **[DOCUMENTATION.md](DOCUMENTATION.md)**.

Try the [new year-end sample](public/samples/restaurant-year-end-sample.xlsx). It includes refunds, currency text, cross-year dates, and an unavailable recorded balance. The [basic sample](public/samples/restaurant-finance-sample.xlsx) and [changed version](public/samples/restaurant-finance-changed.xlsx) prove that changing one cell changes the winning outlet.

Assumptions: original data is a September–November 2026 snapshot; “last month” means the latest recorded month; “best” means net sales, not profit; due today is not overdue; cash scenarios assume no other movements. No payments are executed.

OpenAI Codex helped with implementation, workbook inspection, UI, and tests. The new sample uses Artifact Tool. Automated tests and the built-in browser verify live calculations; AI use is disclosed in the documentation.
