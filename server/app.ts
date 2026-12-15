import "dotenv/config";
import express from "express";
import multer from "multer";
import { randomUUID, timingSafeEqual } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import { loadData } from "./data.ts";
import { planQuestion } from "./planner.ts";
import { calculate } from "./finance.ts";
import { answerPdf } from "./pdf.ts";
import { transcribe } from "./voice.ts";
import { aiStatus, voiceReady, configuredProviders } from "./providers.ts";
import { restoreAnswer, signAnswer } from "./receipts.ts";
import {
  conversations,
  history,
  prior,
  save,
  getAnswer,
  removeConversation,
} from "./store.ts";
const data = await loadData();
const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));
app.use((_req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Referrer-Policy", "same-origin");
  next();
});
// Optional shared access key. Keep this single-customer demo private when deployed.
app.use("/api", (req, res, next) => {
  // Hosting health checks carry no customer data and must work without a key.
  if (req.path === "/health") return next();
  const expected = process.env.APP_ACCESS_KEY;
  if (!expected) return next();
  const supplied = String(req.headers["x-access-key"] || "");
  const a = Buffer.from(supplied),
    b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b))
    return res
      .status(401)
      .json({ error: "Enter the workspace access key in Settings." });
  next();
});
const limits = new Map<string, { start: number; count: number }>();
app.use("/api/chat", (req, res, next) => {
  const key = req.ip || "local";
  const now = Date.now();
  let row = limits.get(key);
  if (!row || now - row.start > 60000) {
    row = { start: now, count: 0 };
    limits.set(key, row);
  }
  if (++row.count > 30)
    return res
      .status(429)
      .json({ error: "Please wait a moment before asking another question." });
  next();
});
app.get("/api/health", (_req, res) =>
  res.json({ ok: true, checksPassed: data.checks.every((c) => c.passed) }),
);
app.get("/api/meta", (_req, res) =>
  res.json({
    company: "Namma Oota Kitchens",
    filename: data.filename,
    hash: data.hash,
    asOf: data.asOf,
    loadedAt: data.loadedAt,
    outlets: data.outlets,
    counts: {
      sales: data.sales.length,
      payouts: data.payouts.length,
      invoices: data.invoices.length,
      bank: data.bank.length,
    },
    sheets: Object.entries(data.sheets).map(([name, rows]) => ({
      name,
      rows: rows.length,
    })),
    issues: data.issues.map(({ refs, ...issue }) => issue),
    checks: data.checks,
    ai: aiStatus(),
    hosting: process.env.VERCEL ? "vercel" : "local",
    historyStorage: process.env.VERCEL ? "browser" : "browser-and-sqlite",
    capabilities: {
      voice: voiceReady(),
      aiPlanner: configuredProviders().length > 0,
      telegram: !!process.env.TELEGRAM_BOT_TOKEN,
      telegramUsername: process.env.TELEGRAM_BOT_USERNAME || null,
    },
  }),
);
app.get("/api/conversations", (_req, res) => res.json(conversations()));
app.get("/api/conversations/:id", (req, res) =>
  res.json(history(req.params.id)),
);
app.delete("/api/conversations/:id", (req, res) => {
  removeConversation(req.params.id);
  res.json({ ok: true });
});
app.post("/api/chat", async (req, res) => {
  const { message, conversationId } = z
    .object({
      message: z.string().trim().min(1).max(2000),
      conversationId: z.string().min(1).max(150).optional(),
      contextReceipt: z.string().max(16000).optional(),
    })
    .parse(req.body);
  const id = conversationId || randomUUID();
  const context = req.body.contextReceipt
    ? restoreAnswer(req.body.contextReceipt, data).plan
    : prior(id);
  const plan = await planQuestion(message, data, context);
  const answer = calculate(message, plan, data);
  answer.receipt = signAnswer(answer, data);
  save(id, answer);
  res.json({ conversationId: id, answer });
});
const csv = (v: unknown) => {
  const s = String(v ?? "");
  return (
    '"' + (/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replaceAll('"', '""') + '"'
  );
};
function requestAnswer(req: express.Request) {
  const receipt = req.headers["x-answer-receipt"];
  if (typeof receipt === "string") {
    const answer = restoreAnswer(receipt, data);
    if (answer.id !== req.params.id)
      throw new Error("Calculation receipt does not match this answer.");
    return answer;
  }
  return getAnswer(String(req.params.id));
}
app.get("/api/answers/:id/pdf", async (req, res) => {
  const a = requestAnswer(req);
  if (!a) return res.status(404).json({ error: "Answer not found." });
  res.set("Content-Type", "application/pdf");
  res.set(
    "Content-Disposition",
    `attachment; filename="tabletalk-${a.kind}-${a.id.slice(0, 8)}.pdf"`,
  );
  res.send(await answerPdf(a));
});
app.get("/api/answers/:id/evidence", (req, res) => {
  const a = requestAnswer(req);
  if (!a) return res.status(404).json({ error: "Answer not found." });
  const grouped = a.sources.map((s) => ({
    sheet: s.sheet,
    rows: data.sheets[s.sheet].filter((r) =>
      a.refs.some((ref) => ref.sheet === s.sheet && ref.row === r.row),
    ),
  }));
  res.json({ hash: data.hash, sources: grouped });
});
app.get("/api/answers/:id/csv", (req, res) => {
  const a = requestAnswer(req);
  if (!a) return res.status(404).json({ error: "Answer not found." });
  const lines = [
    ["Source sheet", "Excel row", "Field", "Value"].map(csv).join(","),
  ];
  for (const ref of a.refs) {
    const row = data.sheets[ref.sheet]?.find((r) => r.row === ref.row);
    if (row)
      for (const [key, value] of Object.entries(row.values))
        lines.push([ref.sheet, ref.row, key, value].map(csv).join(","));
  }
  res.set("Content-Type", "text/csv; charset=utf-8");
  res.set(
    "Content-Disposition",
    `attachment; filename="tabletalk-evidence-${a.id.slice(0, 8)}.csv"`,
  );
  res.send("\uFEFF" + lines.join("\r\n"));
});
app.get("/api/sources/:sheet", (req, res) => {
  const rows = data.sheets[req.params.sheet];
  if (!rows) return res.status(404).json({ error: "Sheet not found." });
  const skip = Math.max(0, Number(req.query.offset) || 0);
  res.json({
    sheet: req.params.sheet,
    total: rows.length,
    rows: rows.slice(skip, skip + 50),
  });
});
app.get("/api/workbook", (_req, res) =>
  res.download(path.resolve(process.env.DATA_FILE || data.filename)),
);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: (process.env.VERCEL ? 3 : 20) * 1024 * 1024 },
});
app.post("/api/transcribe", upload.single("audio"), async (req, res) => {
  if (!req.file)
    return res.status(400).json({ error: "Attach an audio file." });
  if (!/^(audio|video)\//.test(req.file.mimetype))
    return res.status(400).json({ error: "Please choose an audio recording." });
  const text = await transcribe(
    req.file.buffer,
    req.file.originalname,
    req.file.mimetype,
  );
  res.json({ text });
});
app.use("/api", (_req, res) =>
  res.status(404).json({ error: "API route not found." }),
);
app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      res
        .status(413)
        .json({
          error: `Please use an audio clip smaller than ${process.env.VERCEL ? "3" : "20"} MB.`,
        });
      return;
    }
    console.error(err.message);
    res
      .status(
        err instanceof z.ZodError
          ? 400
          : err.message.includes("receipt") ||
              err.message.includes("workbook has changed")
            ? 409
            : 500,
      )
      .json({
        error:
          err instanceof z.ZodError
            ? "Please enter a question under 2,000 characters."
            : err.message || "Something went wrong. Please try again.",
      });
  },
);
export default app;
