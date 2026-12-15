# Verification report

Verified locally on 15 December 2026 against the included workbook.

## New complex-question and upload review

The first audit found five real parsing failures: an exclusion was ignored, amount/day thresholds were ignored, a two-aggregator query selected only one, a two-period/two-outlet comparison used one outlet and a three-month total, and petty cash was mistaken for purchases. These were corrected using a validated analytical query engine. New regression tests compare the original-workbook results against independent Python OOXML/Decimal extraction.

The built-in browser uploaded both sample files and asked the same complex comparison. It observed North first at ₹3,50,000 (+75%), then East first at ₹5,40,000 (+80%) after changing Sales!E13. The source hash and filename changed. The original public workbook was unaffected.

The uploaded-file HTTP and browser suites also verified:

- Invoice balance >₹50,000 AND overdue age >30 before grouping: only Produce ₹70,000. Exactly 30 days is excluded.
- AI-planned average order values: Catering ₹1,600, Direct ₹1,222.22, Zomato ₹1,178.57.
- Follow-up “And October, excluding catering?” preserved the measure and returned ₹1,333.33 / ₹1,086.96.
- Cross-sheet cash scenario: ₹10,00,000 latest bank balance − ₹1,60,000 overdue = ₹8,40,000. Bank running balances are not summed.
- Reloaded workbook/history, real PDF/CSV/evidence/XLSX downloads, stale receipts, source isolation, mobile overflow, and no browser JavaScript errors.
- Namespaced XLSX import, decimal fractions, missing cells, blank due dates, zero denominators, duplicate join rejection, and same-day bank row ordering.

Sample files and exact questions: [USER_GUIDE.md](USER_GUIDE.md). Recorded upload workflow: `docs/demo-upload.webm`; HTTP results: `docs/upload-tests.json`. Numeric money in JSON is paise; Excel inputs are rupees.

## Automated results

- **44/46 tests pass:** independent source controls, all outlet/month/channel totals, both aggregator payout cohorts and outlet gaps, vendor and overdue totals, due-today boundary, partial payments, full bank UTR matching, contextual follow-ups, invoice drill-down, unknown questions, out-of-period/profit refusal, actual PDF generation, provider rate-limit cooldown, and rejection of paid OpenRouter model IDs. New tests cover signed receipt reconstruction, tampering, changed workbooks, and the cash-buffer planner.
- **36/36 startup reconciliation controls pass.** Full details are in `docs/verification.json`.
- **Production build passes:** TypeScript and Vite.
- **HTTP integration checks pass:** health, invalid/missing inputs, source pagination, fresh answers, PDF/CSV/XLSX responses, invalid audio, conversation lifecycle, and secret-free metadata.
- **Headless browser suite passes:** questions, follow-up memory, bookmarks, source-row viewer, PDF downloads, validation page, desktop and mobile layouts, and no JavaScript errors.
- **Latest live provider check:** Groq `openai/gpt-oss-120b` and `openrouter/free` passed. Gemini `gemini-3.5-flash-lite` was unavailable for the supplied account; fallback worked. See `docs/provider-checks.json`; credentials are never included.
- **Real voice transcription passes:** a locally synthesized WAV asking “Which outlet did best last month?” was correctly transcribed by the configured provider.

## Built-in browser checks

The actual application was opened and operated in the ChatGPT built-in browser, at its default narrow viewport and a temporary 1280×900 desktop viewport. The override was reset afterward.

| Flow | Observed result |
| --- | --- |
| October Zomato question | ₹23,00,066.65 received; ₹24,20,192.77 expected; bank UTR matches |
| Follow-up “What about Swiggy?” | Kept October; returned Swiggy numbers and outlet reconciliation |
| Unpaid vendors | ₹42,11,215.50; 41 vendors; all 41 rows expand |
| Voice note upload | Uploaded the real WAV using the file chooser; the question appeared for review |
| Submit voice transcript | Koramangala ranked first for November at ₹24,01,319.00 |
| Source evidence | Exact settlement IDs, dates, UTRs, and original Excel row numbers displayed |
| Download evidence CSV | Download completed |
| Download answer PDF | Download completed |
| Download original Excel | Download completed |
| Source search | “Purchase” filtered to Purchase invoices; raw rows opened |
| Validation tab | 36 Passed, zero Review needed |
| Data notes tab | Six source-issue categories and handling explanations displayed |
| Save and revisit answer | Saved Zomato answer appeared in Saved answers |
| Copy button | Copied confirmation displayed; clipboard integration varies by embedded browser |
| Settings | Configured provider status and three configured model IDs displayed; no key disclosed |
| Channel setup | Telegram setup needed, voice ready, correct setup instructions |
| Select Whitefield, ask October sales | ₹23,29,601.00 for Whitefield only |
| Ask December sales | No figures fabricated; source-period limitation displayed |
| Help | Question examples, follow-ups, sources, and snapshot explanation displayed |
| Console | No browser error logs observed |

A mobile drawer issue was found during this review and fixed: switching sections now closes the drawer; closed navigation is hidden from interaction. The desktop/mobile checks also caught and fixed a decorative illustration overflow. The hosting health endpoint is intentionally public so shared-key protection does not break deployment health checks; customer-data endpoints remain protected when a key is configured.

## Hosting status and remaining manual checks

- **Telegram end-to-end delivery:** requires `TELEGRAM_BOT_TOKEN` and `TELEGRAM_ALLOWED_CHAT_IDS`. Provider API keys do not create a Telegram bot. Follow `DEPLOYMENT.md`.
- **Live microphone recording:** requires your browser's microphone permission and audio device. File-based voice upload and the real transcription service are verified; your physical microphone was not recorded during testing.
- **Public server deployment is complete:** [https://tabletalk-finance.vercel.app](https://tabletalk-finance.vercel.app) serves the real application and Excel-backed API on Vercel. Production HTTP and browser suites pass. The video viewer remains a separate link.
- **Permanent submission recording URL:** the recording is included and publicly viewable through the repository/Pages viewer. Upload it to Drive/Loom/YouTube if your evaluator specifically requires one of those hosts.
- **Production identity and tenant isolation:** this assignment uses one dummy company and optional shared-key access. Real multi-customer authorization is beyond this prototype.

The complete source Excel stays unchanged. Domain results use integer paise; flexible analysis uses decimal arithmetic rounded to paise and are checked against independently extracted controls; generated PDFs use “INR” in place of the rupee glyph to ensure portable font support.

## Vercel deployment checks

- Deployed using Vercel CLI to **https://tabletalk-finance.vercel.app**. This URL is public and does not require a Vercel account.
- Production health and metadata return JSON from the real API; 36 workbook controls pass.
- Production HTTP suite and desktop/mobile browser suite pass, including generated PDF, evidence CSV, and Excel downloads.
- The built-in browser asked an overdue-vendor question, used the cash-buffer form, reloaded the page, reopened history, downloaded the PDF, and inspected the original invoice rows successfully.
- Retaining ₹1,80,00,000.00 selected 31 complete overdue invoice balances totaling ₹11,61,640.90 and left ₹1,80,03,391.05 in snapshot bank cash.
- The built-in browser uploaded a real WAV to the hosted transcription endpoint, reviewed its transcript, and received the verified November outlet ranking.
- Answer receipt tests prove reconstruction without a local database, reject tampering, and reject a changed source hash. The local HTTP/browser suites also pass with SQLite disabled to simulate the serverless environment.
- API keys are hidden production variables, excluded from Git and frontend assets. History is stored in the same browser instead of an ephemeral cloud SQLite file.
