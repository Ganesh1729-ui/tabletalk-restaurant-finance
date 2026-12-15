import "./index.ts";
if (process.env.RUN_TELEGRAM_WITH_WEB === "true") {
  if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_ALLOWED_CHAT_IDS)
    console.error("Telegram was not started: add token and allowed chat IDs.");
  else
    import("./telegram.ts").catch(() =>
      console.error(
        "Telegram stopped. Check token, allowlist, and whether another poller is running.",
      ),
    );
}
