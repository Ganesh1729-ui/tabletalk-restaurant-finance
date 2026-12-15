# Deployment and your manual steps

## Current project

The complete app is in this folder. It includes the original Excel workbook, frontend, API, Telegram adapter, PDF generation, tests, video, Dockerfile, and Render blueprint. The local URL is **http://localhost:3000**.

The supplied primary **Gemini, Groq, and OpenRouter keys are configured locally in `.env`**. Each passed a real request. Gemini 3.5 Flash-Lite is the primary question planner; Groq GPT-OSS 120B and OpenRouter's free router are fallbacks. Groq Whisper Large V3 Turbo successfully transcribed a spoken question. Extra paid-provider keys were not needed or activated.

Never commit `.env`, paste keys into hosting screenshots, or put keys in variables prefixed `VITE_`. The keys shared in chat should be rotated before production; replace them in `.env` and your hosting environment after rotation.

## 1. Start or restart locally

Requires Node.js 24.

```powershell
npm ci
npm run build
npm start
```

Open http://localhost:3000. Stop an existing server before starting another on the same port. After changing `.env` or the Excel file, restart the server. `npm run dev` starts the development server with the same API.

If you are setting up a fresh checkout, copy `.env.example` to `.env` first. Keep an existing `.env` because it already contains the local credentials.

## 2. Free-tier provider settings

```dotenv
AI_PROVIDER=auto
AI_DAILY_REQUEST_LIMIT=100
GEMINI_API_KEY=your-new-key
GEMINI_MODEL=gemini-3.5-flash-lite
GROQ_API_KEY=your-new-key
GROQ_MODEL=openai/gpt-oss-120b
GROQ_TRANSCRIPTION_MODEL=whisper-large-v3-turbo
OPENROUTER_API_KEY=your-new-key
OPENROUTER_MODEL=openrouter/free
```

`auto` tries Gemini, then Groq, then the free OpenRouter route. Authentication failures, timeouts, and exhausted quotas fall back safely; the app does not rotate through keys to evade quotas. Text calculations still work using the local parser if all providers fail. `AI_PROVIDER=local` disables remote question planning.

Use accounts/projects on their **Free** plan and keep billing disabled or set provider spending limits to zero. A model being free-tier eligible does not make a paid account free. The application cannot change the provider's billing plan. OpenRouter is restricted to `openrouter/free` or explicit `:free` model IDs. Gemini is restricted to the verified Flash-Lite family. The local daily limit is per process and resets after a restart; provider account limits are authoritative. No XAI, Together, or Fireworks calls are made.

Verified model and pricing references, checked 15 December 2026:

- [Gemini 3.5 Flash-Lite](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite) and [free-tier pricing](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite).
- [Groq models](https://console.groq.com/docs/models) and [Free plan rate limits](https://console.groq.com/docs/rate-limits).
- [OpenRouter free router](https://openrouter.ai/openrouter/free).

Run `npm run check:providers` to verify live connections without printing credentials. Its voice check uses `runtime/test-question.wav` if available. The local test fixture is a synthetic voice saying “Which outlet did best last month?”.

## 3. Connect Telegram — needs your account

1. Open [@BotFather](https://t.me/BotFather), send `/newbot`, and choose a name and unique username. Copy the token into `.env` as `TELEGRAM_BOT_TOKEN`. Keep it private.
2. Open your new bot and send `/start`. Do not start the polling worker yet.
3. Run `npm run telegram:setup`. It verifies the token and prints the bot's public username and private chat ID, without printing the token.
4. Set `TELEGRAM_BOT_USERNAME` to the username without `@`, and `TELEGRAM_ALLOWED_CHAT_IDS` to your chat ID. Multiple explicitly authorized IDs can be comma-separated.
5. Run `npm run telegram` in a second terminal. Only allowlisted chats are served.
6. Ask the three assignment questions, then a follow-up such as “What about Swiggy?”. Send a voice note. Send `/pdf` after any answer to receive a PDF. `/new` starts a new context; `/help` lists capabilities.

You do not need a public URL or webhook for Telegram because the adapter uses long polling. Run only one poller for the token. To run the bot with the production web server on one host, set `RUN_TELEGRAM_WITH_WEB=true` and use `npm start`; do not also run a separate poller. Restart the web server after adding the bot username so its Telegram button appears.

**This is the only missing channel credential.** AI-provider keys are not Telegram bot tokens. A public bot link can only be supplied after your bot has been created and tested.

## 4. Deploy the web app on Render — needs your hosting login

1. Open [Render](https://dashboard.render.com), select **New → Blueprint**, and connect the public repository. Choose the supplied `render.yaml`.
2. Paste rotated provider keys into Render's environment settings. Add `APP_ACCESS_KEY` with a private workspace password, and optionally the Telegram settings above. Keys belong in Render settings, never in GitHub files.
3. Deploy. The blueprint uses `npm ci && npm run build`, starts `npm start`, and checks `/api/health`. The app listens on the platform's `PORT`.
4. Open the generated HTTPS URL. Enter `APP_ACCESS_KEY` in Workspace settings. Verify source counts, all checks passing, the sample questions, PDF and CSV downloads, and voice transcription.
5. Put the verified HTTPS URL in the README and assignment submission. The public GitHub Pages link is a **video viewer**, not the running finance API.

Free hosting may sleep and has an ephemeral filesystem. SQLite history and Telegram offsets under `runtime/` can be lost on a deploy or restart; the workbook remains in Git. Use a persistent disk or external database for durable production history. Free web-host sleep also interrupts Telegram polling; use an always-on host when channel availability matters. Check the platform's current free-plan terms before deployment.

Docker alternative:

```sh
docker build -t tabletalk .
docker run --rm -p 3000:3000 --env-file .env -v tabletalk-data:/app/runtime tabletalk
```

## 5. Verification and your final submission

```sh
npm test
npm run verify
npm run build
npm run check:providers
# Keep the server running for browser checks:
npx playwright install chromium
npm run test:browser
```

- [ ] Open the app in your own browser and ask at least three questions.
- [ ] Verify the October Zomato amount is ₹23,00,066.65 and vendor outstanding is ₹42,11,215.50.
- [ ] Confirm you can inspect source rows and download a PDF.
- [ ] Configure and verify the Telegram bot, including an unauthorized chat being ignored.
- [ ] Upload `docs/demo.webm` to your Google Drive, set **Anyone with the link → Viewer**, and copy the sharing URL if the submission requires Drive/Loom/YouTube specifically. The repository also includes an openly accessible video viewer.
- [ ] Submit the public repository link, recording link, deployed web URL, and verified Telegram bot link.

The checked-in recording shows five real questions, source evidence, the overdue-payment scenario, and a follow-up. To record a fresh video with the app running: `npm run demo:record`.

## Limits to be aware of

The data ends on 30 November 2026. “Last month” is pinned to November for this assignment. No real payments or calls are executed. This is one-company software with a shared access key; real multi-customer hosting needs tenant-specific authentication and data isolation. The remaining npm audit findings are moderate advisories in ExcelJS's archive-writing dependency chain; arbitrary workbook upload is not exposed. Re-check dependencies before production.
