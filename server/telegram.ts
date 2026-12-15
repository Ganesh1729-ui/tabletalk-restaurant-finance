import "dotenv/config";
import fs from "node:fs/promises";
import { loadData } from "./data.ts";
import { planQuestion } from "./planner.ts";
import { calculate, answerText } from "./finance.ts";
import { answerPdf } from "./pdf.ts";
import { transcribe } from "./voice.ts";
import { history, prior, save } from "./store.ts";
const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) throw new Error("Set TELEGRAM_BOT_TOKEN in .env. See README.");
const allowed = new Set(
  (process.env.TELEGRAM_ALLOWED_CHAT_IDS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
);
if (!allowed.size)
  throw new Error(
    "Set TELEGRAM_ALLOWED_CHAT_IDS before starting. Run the documented getUpdates command to find your chat ID.",
  );
const base = `https://api.telegram.org/bot${token}`;
async function call(method: string, body: Record<string, unknown>) {
  const r = await fetch(`${base}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(40000),
  });
  const result = await r.json();
  if (!result.ok)
    throw new Error(`Telegram ${method} failed: ${result.description}`);
  return result.result;
}
const send = async (chat: number, text: string) => {
  for (let i = 0; i < text.length; i += 3800)
    await call("sendMessage", {
      chat_id: chat,
      text: text.slice(i, i + 3800),
      link_preview_options: { is_disabled: true },
    });
};
const data = await loadData();
await fs.mkdir("runtime", { recursive: true });
let offset = Number(
  await fs.readFile("runtime/telegram-offset", "utf8").catch(() => "0"),
);
console.log(
  "Telegram finance assistant started. Allowlist enforced; polling for text and voice notes.",
);
let stopping = false;
process.on("SIGINT", () => {
  stopping = true;
});
process.on("SIGTERM", () => {
  stopping = true;
});
while (!stopping) {
  try {
    const updates = await call("getUpdates", {
      offset,
      timeout: 25,
      allowed_updates: ["message"],
    });
    for (const u of updates) {
      const m = u.message;
      if (m && allowed.has(String(m.chat.id))) {
        const id = `telegram:${m.chat.id}`;
        try {
          if (m.text === "/start" || m.text === "/help") {
            await send(
              m.chat.id,
              "Welcome to TableTalk — Namma Oota Kitchens. Ask about sales, aggregator payouts, vendors, or bank cash for Sep–Nov 2026. Try: “How much did Zomato pay us in October?” Follow-ups remember the topic. Send /pdf after an answer to download it. Send /new to reset context. Voice notes use the configured Groq or Gemini key.",
            );
          } else if (m.text === "/new") {
            await fs.writeFile(
              `runtime/reset-${m.chat.id}`,
              new Date().toISOString(),
            );
            await send(
              m.chat.id,
              "New conversation. What would you like to know?",
            );
          } else if (m.text === "/pdf") {
            const a = history(id).at(-1);
            if (!a)
              await send(m.chat.id, "Ask a question first, then send /pdf.");
            else {
              const form = new FormData();
              form.set("chat_id", String(m.chat.id));
              form.set(
                "document",
                new Blob([new Uint8Array(await answerPdf(a))]),
                "TableTalk-answer.pdf",
              );
              const r = await fetch(`${base}/sendDocument`, {
                method: "POST",
                body: form,
              });
              if (!(await r.json()).ok) throw new Error("PDF delivery failed.");
            }
          } else {
            let question = m.text;
            if (m.voice) {
              if (m.voice.file_size > 20 * 1024 * 1024)
                throw new Error("Voice notes must be under 20 MB.");
              const f = await call("getFile", { file_id: m.voice.file_id });
              const audio = await fetch(
                `https://api.telegram.org/file/bot${token}/${f.file_path}`,
              );
              question = await transcribe(
                new Uint8Array(await audio.arrayBuffer()),
                "voice.ogg",
                "audio/ogg",
              );
              await send(m.chat.id, `Heard: ${question}`);
            }
            if (question) {
              if (question.length > 2000)
                throw new Error(
                  "Please keep questions under 2,000 characters.",
                );
              await call("sendChatAction", {
                chat_id: m.chat.id,
                action: "typing",
              });
              const last = history(id).at(-1);
              const reset = await fs
                .readFile(`runtime/reset-${m.chat.id}`, "utf8")
                .catch(() => "");
              const previous =
                last && last.createdAt > reset ? prior(id) : undefined;
              const answer = calculate(
                question,
                await planQuestion(question, data, previous),
                data,
              );
              save(id, answer);
              await send(m.chat.id, answerText(answer));
            } else
              await send(m.chat.id, "Send a text question or a voice note.");
          }
        } catch (e) {
          await send(m.chat.id, (e as Error).message);
        }
      }
      offset = u.update_id + 1;
      await fs.writeFile("runtime/telegram-offset", String(offset));
    }
  } catch (e) {
    console.error("Telegram polling failed; retrying in 5 seconds.");
    await new Promise((r) => setTimeout(r, 5000));
  }
}
