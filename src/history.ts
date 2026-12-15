import type { Answer } from "../server/types";
let key = "tabletalk-history-v2";
type Saved = Record<string, Answer[]>;
let memory: Saved | undefined;
function read(): Saved {
  const next =
    "tabletalk-history-v2" +
    (localStorage.getItem("tabletalk-source") &&
    localStorage.getItem("tabletalk-source") !== "default"
      ? "-" + localStorage.getItem("tabletalk-source")
      : "");
  if (next !== key) {
    key = next;
    memory = undefined;
  }
  if (memory) return memory;
  try {
    memory = JSON.parse(localStorage.getItem(key) || "{}");
  } catch {
    memory = {};
  }
  return memory!;
}
function write(value: Saved) {
  memory = value;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Current conversation remains usable if browser storage is full. */
  }
}
export const localHistory = (id: string) => read()[id] || [];
export function remember(id: string, answer: Answer) {
  const saved = read();
  saved[id] = [
    ...(saved[id] || []).filter((a) => a.id !== answer.id),
    answer,
  ].slice(-25);
  const keep = Object.entries(saved)
    .sort(([, a], [, b]) =>
      (b.at(-1)?.createdAt || "").localeCompare(a.at(-1)?.createdAt || ""),
    )
    .slice(0, 20);
  write(Object.fromEntries(keep));
}
export const localConversations = () =>
  Object.entries(read())
    .filter(([, a]) => a.length)
    .map(([id, a]) => ({
      id,
      title: a[0].question.slice(0, 85),
      updated: a.at(-1)!.createdAt,
    }));
export function forget(id: string) {
  const saved = read();
  delete saved[id];
  write(saved);
}
export function answerReceipt(id: string) {
  for (const answers of Object.values(read())) {
    const a = answers.find((a) => a.id === id);
    if (a?.receipt) return a.receipt;
  }
  return undefined;
}
