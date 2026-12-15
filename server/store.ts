import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import type { Answer, Plan } from "./types.ts";
fs.mkdirSync("runtime", { recursive: true });
const db = new DatabaseSync("runtime/tabletalk.sqlite");
db.exec(
  "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, title TEXT NOT NULL, updated TEXT NOT NULL); CREATE TABLE IF NOT EXISTS answers (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL); CREATE INDEX IF NOT EXISTS answers_conversation ON answers(conversation_id, created);",
);
export const conversations = () =>
  db
    .prepare(
      "SELECT id,title,updated FROM conversations ORDER BY updated DESC LIMIT 50",
    )
    .all();
export function history(id: string): Answer[] {
  return (
    db
      .prepare(
        "SELECT body FROM answers WHERE conversation_id=? ORDER BY created",
      )
      .all(id) as { body: string }[]
  ).map((r) => JSON.parse(r.body));
}
export const prior = (id: string): Plan | undefined => history(id).at(-1)?.plan;
export function save(conversationId: string, a: Answer) {
  db.prepare(
    "INSERT INTO conversations(id,title,updated) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated",
  ).run(conversationId, a.question.slice(0, 85), a.createdAt);
  db.prepare(
    "INSERT INTO answers(id,conversation_id,body,created) VALUES(?,?,?,?)",
  ).run(a.id, conversationId, JSON.stringify(a), a.createdAt);
}
export function getAnswer(id: string): Answer | undefined {
  const row = db.prepare("SELECT body FROM answers WHERE id=?").get(id) as
    { body: string } | undefined;
  return row ? JSON.parse(row.body) : undefined;
}
export function removeConversation(id: string) {
  db.prepare("DELETE FROM answers WHERE conversation_id=?").run(id);
  db.prepare("DELETE FROM conversations WHERE id=?").run(id);
}
