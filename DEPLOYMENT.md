# Deployment and manual steps

## Working links

- Website: https://tabletalk-finance.vercel.app
- Source: https://github.com/Ganesh1729-ui/tabletalk-restaurant-finance
- Recording: https://ganesh1729-ui.github.io/tabletalk-restaurant-finance/
- Test details: [TEST_REPORT.md](TEST_REPORT.md)

The website and real API were deployed using **Vercel CLI**. The GitHub Pages link above is only the recording viewer.

## Why the Vercel version is different

Vercel functions do not provide a durable local SQLite database. The hosted version keeps history in the user's browser and returns a signed calculation receipt with each answer. That receipt lets the API rebuild a PDF or source evidence on any instance. Local development can still use SQLite.

The original Excel and PDF font files are included in the function bundle. Server TypeScript sources are explicitly included because the Node runtime loads the existing typed modules. The frontend is built to `dist/`; `/api/*` goes to the Express function. See `vercel.json`.

## Excel uploads on Vercel

The upload button accepts XLSX files up to 2 MB. A signed workbook token is saved in the browser's IndexedDB and sent in POST request bodies for queries, source views, and exports. The function validates it and parses the file on a cache miss. No paid database or external object store is required for this prototype. The token is not encryption, a permanent backup, or a public sharing URL. Keep `ANSWER_SIGNING_KEY` stable: rotating it invalidates stored workbook tokens as well as answer receipts.

The original workbook remains bundled in the function. Uploads never overwrite that file. Each hash has separate local conversation history. See [USER_GUIDE.md](USER_GUIDE.md) for expected results, supported operations, file requirements, and manual steps. The original's 36 controls do not certify an uploaded workbook; imports have separate structural checks.

## Redeploy from this computer

```powershell
npm ci
npm test
npm run build
vercel whoami
vercel link --yes --project tabletalk-finance
vercel deploy --prod --yes
```

The project is already linked locally. The `.vercel/` folder is private machine configuration and is ignored by Git. Sign in using `vercel login` only if the CLI is not authenticated. Use the stable production URL, not the long deployment preview URL, which may ask for a Vercel login.

## Environment variables

The supplied primary Gemini, Groq, and OpenRouter keys have been configured as hidden Production variables. Never put them in the frontend or in a `VITE_*` variable.

| Variable | Purpose |
| --- | --- |
| GEMINI_API_KEY | Primary question interpretation |
| GEMINI_MODEL | gemini-3.5-flash-lite |
| GROQ_API_KEY | Query fallback and voice transcription |
| GROQ_MODEL | openai/gpt-oss-120b |
| GROQ_TRANSCRIPTION_MODEL | whisper-large-v3-turbo (default) |
| OPENROUTER_API_KEY | Free-model fallback |
| OPENROUTER_MODEL | openrouter/free |
| ANSWER_SIGNING_KEY | Random secret for calculation receipts; keep stable across deployments |
| AI_PROVIDER | auto, or local to disable remote planning |
| AI_DAILY_REQUEST_LIMIT | Per-instance safety cap, default 100 |
| APP_ACCESS_KEY | Optional shared password; leave empty for the public dummy-data demo |

To update keys, use **Vercel → Project → Settings → Environment Variables**, then redeploy. Alternatively, on this Windows machine `node scripts/configure-vercel.mjs` reads the ignored local `.env` and uploads only the required variables without printing values. On another OS set `VERCEL_CLI_PATH` to the Vercel CLI's `dist/vc.js`, or use `vercel env add NAME production`.

Keep free-plan accounts or zero provider spending limits. Free-tier eligible models can be billed on paid accounts; the app cannot change that account setting. OpenRouter is restricted to the free router or explicit `:free` IDs. The app does not rotate keys to evade quotas. XAI, Together, and Fireworks are not activated.

Do not commit `.env`. Rotate keys shared in chat before using real customer data. Changing `ANSWER_SIGNING_KEY` invalidates stored workbook tokens and older calculation receipts; changing the workbook hash also makes older receipts stale.

## Test the deployed website

```powershell
$env:TEST_URL='https://tabletalk-finance.vercel.app'
npm run test:http
npm run test:browser
npm run test:uploads
node scripts/upload-browser.mjs
```

The browser test needs Chromium: `npx playwright install chromium`.

Also try a vendor question, set the cash buffer to `18000000` rupees, and calculate a payment plan. It should keep at least ₹1.8 crore in snapshot bank cash. Reload the page, open the recent conversation, then download the PDF and view sources again.

Voice uploads on Vercel are limited to **3 MB** because functions have request-size limits. Use a short voice note. Your own microphone requires browser permission. For the shared demo, browser history stays on that device; it is not synchronized between users or devices.

## Connect Telegram — your manual step

A model API key is not a Telegram bot token.

1. Create a bot with [@BotFather](https://t.me/BotFather), using `/newbot`.
2. Put its token in the local `.env` as `TELEGRAM_BOT_TOKEN`.
3. Open the new bot and send `/start`.
4. Run `npm run telegram:setup`. It prints the username and chat ID, without printing the token.
5. Set `TELEGRAM_BOT_USERNAME` (without @) and `TELEGRAM_ALLOWED_CHAT_IDS`.
6. Run `npm run telegram` on your laptop or an always-on host. Try text, voice, follow-ups, and `/pdf`.

This adapter uses long polling. Do not run it inside a Vercel request or start multiple pollers with the same token. The web app is fully hosted on Vercel; continuous Telegram polling needs the separate process. `/new` resets Telegram context.

## Latest provider check

Groq GPT-OSS 120B and OpenRouter/free responded successfully. Gemini 3.5 Flash-Lite was unavailable for the supplied account during the latest check; it remains first in the fallback order and is not required for the locally parsed questions. No key rotation is used to bypass quotas. The website exposes provider readiness without exposing credentials.

## Recording and submission

The original recording shows the original finance questions. `docs/demo-upload.webm` additionally shows sample upload, complex rankings, overdue filters, model-planned average order value, follow-up memory, file persistence, and a changed-cell recalculation. Both are generated from actual running API responses. It is openly viewable at the link above. If your evaluator specifically requires Drive, Loom, or YouTube, upload `docs/demo.webm` there and set **Anyone with the link → Viewer**.

Submit the website URL, public GitHub link, recording link, and your verified Telegram bot URL once you have connected it. The README includes assumptions and how AI coding tools were used.

## Optional other hosts

Docker and `render.yaml` are kept as alternatives. For a single process with the bot on an always-on host, set `RUN_TELEGRAM_WITH_WEB=true` and use `npm start`. Do not also run a second poller.

This is an assignment demo with dummy data. Real customer use needs authentication, tenant-specific access, durable storage, and appropriate provider data policies. See [Vercel Express documentation](https://vercel.com/docs/frameworks/backend/express) and [function limits](https://vercel.com/docs/functions/limitations) for platform behavior.
