import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { calculate } from "./finance.ts";
import { planSchema } from "./planner.ts";
import type { Answer, Data } from "./types.ts";

// Small, signed query receipts work across serverless instances. They contain
// the question and plan, never an AI-written amount or an executable query.
const localKey = randomBytes(32).toString("hex");
export function signingKey() {
  if (process.env.ANSWER_SIGNING_KEY) return process.env.ANSWER_SIGNING_KEY;
  if (process.env.VERCEL)
    throw new Error("ANSWER_SIGNING_KEY must be configured on Vercel.");
  return localKey;
}
export function signAnswer(answer: Answer, data: Data) {
  const payload = Buffer.from(
    JSON.stringify({
      version: 1,
      id: answer.id,
      question: answer.question,
      plan: answer.plan,
      sourceHash: data.hash,
      createdAt: answer.createdAt,
    }),
  ).toString("base64url");
  return `${payload}.${createHmac("sha256", signingKey()).update(payload).digest("base64url")}`;
}
// Reading follow-up context only needs the verified plan. Re-run queries
// exclusively for exports and evidence.
export function readReceipt(token: string, data: Data) {
  if (token.length > 64000) throw new Error("Invalid calculation receipt.");
  const [payload, signature, ...extra] = token.split(".");
  if (!payload || !signature || extra.length)
    throw new Error("Invalid calculation receipt.");
  const expected = createHmac("sha256", signingKey()).update(payload).digest();
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    throw new Error(
      "Calculation receipt could not be verified. Ask the question again.",
    );
  const saved = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  if (saved.version !== 1 || saved.sourceHash !== data.hash)
    throw new Error(
      "The workbook has changed since this answer. Ask again for the updated figures.",
    );
  if (
    typeof saved.question !== "string" ||
    saved.question.length > 2000 ||
    typeof saved.id !== "string"
  )
    throw new Error("Invalid calculation receipt.");
  return {
    id: saved.id as string,
    createdAt: saved.createdAt as string,
    question: saved.question as string,
    plan: planSchema.parse(saved.plan),
  };
}
export function restoreAnswer(token: string, data: Data): Answer {
  const saved = readReceipt(token, data);
  const answer = calculate(saved.question, saved.plan, data);
  answer.id = saved.id;
  answer.createdAt = saved.createdAt;
  answer.receipt = token;
  return answer;
}
