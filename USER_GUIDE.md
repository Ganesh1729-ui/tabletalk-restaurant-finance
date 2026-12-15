# Try your own Excel file

Open [TableTalk](https://tabletalk-finance.vercel.app), click **Upload Excel**, and select an `.xlsx` file. The active filename appears on the start page and in Data sources. New questions use that file. Uploading does not replace the public restaurant dataset for other visitors.

Download [the sample workbook](https://tabletalk-finance.vercel.app/samples/restaurant-finance-sample.xlsx) or [the changed version](https://tabletalk-finance.vercel.app/samples/restaurant-finance-changed.xlsx). These are actual Excel files with Sales, Invoices, Bank, and Expenses sheets. All money is INR.

## A repeatable test

1. Upload `restaurant-finance-sample.xlsx`.
2. Ask: **Rank the top 3 outlets by November net sales excluding catering and compare with October as a percentage.**
3. Expect North: ₹3,50,000, +75%; East: ₹2,40,000, −20%; South: ₹1,80,000, +20%. Total excluding catering: ₹7,70,000.
4. Ask: **Show unpaid invoices above 50000 rupees that are more than 30 days overdue, grouped by category.** Expect Produce: ₹70,000, one invoice. The ₹60,000 Dairy bill is exactly 30 days overdue and is excluded.
5. Ask: **What is the average order value by channel in November? Show total net sales and orders. Sort descending by average order value.** Expect Catering ₹1,600; Direct ₹1,222.22; Zomato ₹1,178.57. These are sales divided by orders, not averages of row-level averages.
6. Follow up: **And October, excluding catering?** Expect Direct ₹1,333.33 and Zomato ₹1,086.96. The follow-up retains the average-order-value measure.
7. Ask: **Which vendors are overdue and how much bank cash remains if we pay every overdue invoice this week?** The snapshot has ₹1,60,000 overdue and ₹10,00,000 bank cash. The scenario leaves ₹8,40,000, assuming no other movements. Bills due on the cutoff date are not overdue.
8. Upload `restaurant-finance-changed.xlsx` and repeat step 2. East becomes first: ₹5,40,000, +80%. Total is ₹10,70,000. Only **Sales!E13** changed, from `100000` to `400000`.
9. Open **View sources**, then download the PDF or evidence CSV. Reload and reopen the conversation: it should retain the selected file and answer.

## Complex questions for the original restaurant workbook

Choose **Use original restaurant data** on the start page or in Data sources.

| Question | Verified result |
| --- | --- |
| Top 3 outlets by October net sales excluding catering, compared with September | Koramangala ₹24,54,619 (+9.07%); Indiranagar ₹23,76,311 (+10.64%); Whitefield ₹20,87,641 (+9.50%) |
| Both Zomato and Swiggy October expected/received/gap | Zomato ₹24,20,192.77 / ₹23,00,066.65 / ₹1,20,126.12; Swiggy ₹21,60,244.89 / ₹21,57,094.89 / ₹3,150 |
| September to November net sales, Whitefield and Indiranagar | Whitefield −₹31,759 (−1.48%); Indiranagar +₹2,01,073 (+9.36%) |
| Whitefield November petty cash and spend without bills | ₹3,380 total; ₹1,640 without bills, including matching BLR04 rows |
| Unpaid invoice balances above ₹50,000 and more than 30 days overdue, grouped by category | Meat & Poultry ₹1,09,470; Dairy ₹97,104; LPG / Fuel ₹58,079.60; Packaging ₹54,881.80 |

Settlement comparisons use scheduled payout dates. A settlement shortfall means expected less recorded receipts, not calendar sales less cash. Filters and basis are shown in the answer.

## File requirements and limits

- One table per visible sheet, with unique column headers within the first 20 populated rows. Use clear names such as Date, Outlet, Net sales, Orders, Due date, Amount paid, and Balance due. Other names can be interpreted by the AI planner.
- Up to 2 MB, 20 data sheets, 80 columns per sheet, 20,000 rows per sheet, and 150,000 populated cells in total. Large expanded ZIP content is rejected.
- Store numeric amounts as numbers. Formula cells need cached results: open and recalculate in Excel before uploading if the importer flags missing values. Missing or erroneous formula results stay unavailable and are listed in Data notes.
- The cutoff is the latest recorded non-due date in the file. “Last month” means the latest recorded month, not the current calendar month. If the file has no valid observation dates, an explicit Data note explains that the UTC upload date is used for ageing. Invalid dates become unavailable and are flagged. No live bank connection is implied.
- Analysis supports filters, detail rows, sums, counts, averages, distinct counts, rankings, period comparisons, safe arithmetic, unique-ID joins, several result sections, and cross-sheet cash scenarios. Up to 250 result rows per section are displayed; source totals use all matching rows. Unsupported operations get an explanation.
- An import check confirms the rows were read. It does not certify a new workbook's accounting. The original workbook separately has 36 reconciliation controls.
- A workbook is retained in this browser's IndexedDB. Conversations are separated by file hash. Clearing browser storage removes that device's copy and history. Upload again to use another device. The signed workbook token travels in request bodies so stateless Vercel instances can process it; it is not a public sharing link or encrypted storage.
- Flexible interpretation requires an available model provider. Common questions have a local parser. A provider outage does not turn into a guessed financial answer.

## Manual work still needed

The website is hosted. You can use uploads, text questions, audio-file transcription, PDF, CSV, and source evidence now. Your microphone needs browser permission.

To activate Telegram, follow [DEPLOYMENT.md](DEPLOYMENT.md): create a bot, add `TELEGRAM_BOT_TOKEN` and `TELEGRAM_ALLOWED_CHAT_IDS` to the ignored `.env`, then run the polling adapter on an always-on process. Those Telegram credentials have not been supplied. The adapter currently uses the original configured workbook; browser uploads are scoped to the website.

The [public recording page](https://ganesh1729-ui.github.io/tabletalk-restaurant-finance/) includes the upload/recalculation demonstration. If the evaluator specifically requires Loom, YouTube, or Drive, upload `docs/demo-upload.webm` there and enable anyone-with-link viewing.
