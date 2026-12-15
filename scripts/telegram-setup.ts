import "dotenv/config";
const key = process.env.TELEGRAM_BOT_TOKEN;
if (!key) throw new Error("Add TELEGRAM_BOT_TOKEN to .env first.");
const url = `https://api.telegram.org/bot${key}`;
const me = await (await fetch(`${url}/getMe`)).json();
if (!me.ok)
  throw new Error("Telegram did not accept the token. Verify it in BotFather.");
console.log(`Bot verified: https://t.me/${me.result.username}`);
const updates = await (await fetch(`${url}/getUpdates`)).json();
const ids = [
  ...new Set(
    (updates.result || [])
      .filter((u: any) => u.message?.chat?.type === "private")
      .map((u: any) => u.message.chat.id),
  ),
];
if (ids.length)
  console.log("Private chat IDs from recent messages:", ids.join(", "));
else
  console.log(
    "Open the bot, send /start, then rerun this command to find your chat ID.",
  );
console.log(
  "Set TELEGRAM_BOT_USERNAME and TELEGRAM_ALLOWED_CHAT_IDS in .env, then run npm run telegram. No token is printed.",
);
