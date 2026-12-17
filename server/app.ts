import "dotenv/config";
import express from "express";
import multer from "multer";
import { randomUUID, timingSafeEqual } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import { importWorkspace, resolveWorkspace } from "./workspaces.ts";
import { describeTables } from "./workbook.ts";
import type { Data } from "./types.ts";
import { loadData } from "./data.ts";
import { planSchema } from "./planner.ts";
import { answerQuestion } from "./conversation.ts";
import { answerPdf } from "./pdf.ts";
import { resultCsv } from "./result-csv.ts";
import { transcribe } from "./voice.ts";
import { aiStatus, voiceReady, configuredProviders } from "./providers.ts";
import { readReceipt, restoreAnswer, signAnswer } from "./receipts.ts";
import {
  conversations,
  history,
  recentAnswers,
  save,
  getAnswer,
  removeConversation,
} from "./store.ts";
const data = await loadData();
const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "4mb" }));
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
const reqData = (res: express.Response): Data =>
  res.locals.workbook?.data || data;
app.use(async (req, res, next) => {
  if (req.path !== "/api/workspaces/request") return next();
  const body = z
    .object({
      sourceToken: z.string().max(2900000),
      path: z.string().max(300),
      method: z.enum(["GET", "POST", "DELETE"]).default("GET"),
      payload: z.any().optional(),
      receipt: z.string().max(64000).optional(),
    })
    .parse(req.body);
  if (
    !/^\/api\/(meta|chat|workbook|conversations(?:\/[^/?]+)?|sources\/[^?]+|answers\/[^/]+\/(pdf|csv|evidence|result\.csv))(?:\?.*)?$/.test(
      body.path,
    )
  )
    throw new Error("Invalid workbook request.");
  res.locals.workbook = await resolveWorkspace(body.sourceToken);
  req.url = body.path;
  req.method = body.method;
  req.body = body.payload || {};
  if (body.receipt) req.headers["x-answer-receipt"] = body.receipt;
  next();
});
const excelUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
});
app.post(
  "/api/workspaces/upload",
  excelUpload.single("workbook"),
  async (req, res) => {
    if (!req.file || !req.file.originalname.toLowerCase().endsWith(".xlsx"))
      return res
        .status(400)
        .json({ error: "Choose an Excel .xlsx file, up to 2 MB." });
    try {
      const { token, data: uploaded } = await importWorkspace(
        req.file.buffer,
        req.file.originalname,
      );
      res.json({
        sourceToken: token,
        hash: uploaded.hash,
        filename: uploaded.filename,
      });
    } catch (e) {
      res.status(400).json({
        error: e instanceof Error ? e.message : "Could not read workbook.",
      });
    }
  },
);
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
app.get("/api/meta", (_req, res) => {
  const data = reqData(res);
  return res.json({
    generic: !!data.generic,
    tables: describeTables(data),
    company: data.generic ? "Uploaded workbook" : "Namma Oota Kitchens",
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
  });
});
app.get("/api/conversations", (_req, res) =>
  res.json(res.locals.workbook ? [] : conversations()),
);
app.post("/api/saved", (req, res) => {
  const {ids} = z.object({ids:z.array(z.uuid()).max(100)}).parse(req.body);
  res.json(ids.map(getAnswer).filter(a=>a?.sourceHash===data.hash));
});
app.param("id", (_req, res, next, id: string) => {
  if (/^telegram:/i.test(id)) return res.status(404).json({ error: "Not found." });
  next();
});
app.get("/api/conversations/:id", (req, res) =>
  res.json(res.locals.workbook ? [] : history(req.params.id)),
);
app.delete("/api/conversations/:id", (req, res) => {
  if (!res.locals.workbook) removeConversation(req.params.id);
  res.json({ ok: true });
});
app.post("/api/chat", async (req, res) => {
  const data = reqData(res);
  const { message, conversationId, contextReceipt, turns, outlet } = z
    .object({
      message: z.string().trim().min(1).max(2000),
      conversationId: z.string().min(1).max(150).refine(id => !/^telegram:/i.test(id)).optional(),
      contextReceipt: z.string().max(64000).optional(),
      outlet: z.string().max(120).refine(name => data.outlets.some(o => o.name === name)).optional(),
      turns: z.array(z.object({
        question: z.string().max(2000),
        summary: z.string().max(2000),
        kind: z.union([planSchema.shape.intent, z.literal("chat")]),
      })).max(6).optional(),
    })
    .parse(req.body);
  const id = conversationId || randomUUID();
  const stored = !turns && conversationId && !res.locals.workbook ? recentAnswers(id, data.hash) : [];
  const context = contextReceipt
    ? readReceipt(contextReceipt, data).plan
    : stored.slice().reverse().find(a => a.kind !== "chat")?.plan;
  const answer = await answerQuestion(message, data, context, turns ?? stored, outlet);
  if (res.destroyed) return;
  if (answer.kind !== "chat") answer.receipt = signAnswer(answer, data);
  else answer.sourceHash = data.hash;
  if (!res.locals.workbook) save(id, answer);
  res.json({ conversationId: id, answer });
});
const csv = (v: unknown) => {
  const s = String(v ?? "");
  return (
    '"' + (/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replaceAll('"', '""') + '"'
  );
};
function requestAnswer(req: express.Request, data: Data) {
  const receipt = req.headers["x-answer-receipt"];
  if (typeof receipt === "string") {
    const answer = restoreAnswer(receipt, data);
    if (answer.id !== req.params.id)
      throw new Error("Calculation receipt does not match this answer.");
    return answer;
  }
  const answer = getAnswer(String(req.params.id));
  return answer?.kind !== "chat" && answer?.sourceHash === data.hash ? answer : undefined;
}
app.get("/api/answers/:id/pdf", async (req, res) => {
  const a = requestAnswer(req, reqData(res));
  if (!a) return res.status(404).json({ error: "Answer not found." });
  res.set("Content-Type", "application/pdf");
  res.set(
    "Content-Disposition",
    `attachment; filename="tabletalk-${a.kind}-${a.id.slice(0, 8)}.pdf"`,
  );
  res.send(await answerPdf(a));
});
app.get("/api/answers/:id/result.csv", (req, res) => {
  const a = requestAnswer(req, reqData(res));
  if (!a) return res.status(404).json({ error: "Answer not found." });
  res.type("text/csv; charset=utf-8");
  res.attachment(`tabletalk-result-${a.id.slice(0, 8)}.csv`);
  res.send(resultCsv(a));
});
app.get("/api/answers/:id/evidence", (req, res) => {
  const data = reqData(res);
  const a = requestAnswer(req, reqData(res));
  if (!a) return res.status(404).json({ error: "Answer not found." });
  const refs = new Set(a.refs.map(r => r.sheet + ":" + r.row));
  const grouped = a.sources.map((s) => ({
    sheet: s.sheet,
    rows: data.sheets[s.sheet].filter((r) =>
      refs.has(s.sheet + ":" + r.row),
    ),
  }));
  res.json({ hash: data.hash, sources: grouped });
});
app.get("/api/answers/:id/csv", (req, res) => {
  const data = reqData(res);
  const a = requestAnswer(req, reqData(res));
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
  const data = reqData(res);
  const rows = data.sheets[req.params.sheet];
  if (!rows) return res.status(404).json({ error: "Sheet not found." });
  const skip = Math.max(0, Number(req.query.offset) || 0);
  res.json({
    sheet: req.params.sheet,
    total: rows.length,
    rows: rows.slice(skip, skip + 50),
  });
});
app.get("/api/workbook", (_req, res) => {
  if (res.locals.workbook) {
    res.type(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.attachment(reqData(res).filename);
    res.send(res.locals.workbook.buffer);
    return;
  }
  res.download(path.resolve(process.env.DATA_FILE || data.filename));
});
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
      res.status(413).json({
        error: `Please use a file smaller than ${_req.path.includes("workspaces/upload") ? "2" : process.env.VERCEL ? "3" : "20"} MB.`,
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
