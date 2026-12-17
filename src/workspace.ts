import { answerReceipt } from "./history";
export type Workspace = { sourceToken: string; hash: string; filename: string };
let active: Workspace | null = null,
  ready: Promise<void> | undefined;
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("tabletalk-workbook", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("source");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
export function loadWorkspace() {
  return (ready ||= db()
    .then(
      (d) =>
        new Promise<void>((resolve) => {
          const r = d.transaction("source").objectStore("source").get("active");
          r.onsuccess = () => {
            active = r.result || null;
            localStorage.setItem("tabletalk-source", active?.hash || "default");
            d.close();
            resolve();
          };
          r.onerror = () => {
            d.close();
            resolve();
          };
        }),
    )
    .catch(() => {}));
}
export function currentWorkspace() {
  return active;
}
export async function setWorkspace(value: Workspace | null) {
  active = value;
  localStorage.setItem("tabletalk-source", value?.hash || "default");
  try {
    const d = await db();
    await new Promise<void>((resolve, reject) => {
      const t = d.transaction("source", "readwrite");
      t.objectStore("source").put(value, "active");
      t.oncomplete = () => {
        d.close();
        resolve();
      };
      t.onerror = () => reject(t.error);
    });
  } catch {
    /* Current tab remains usable if storage is unavailable. */
  }
}
export async function request(url: string, options: RequestInit = {}) {
  await loadWorkspace();
  if (
    active &&
    /^\/api\/(meta|chat|conversations|answers|sources|workbook)(\/|\?|$)/.test(
      url,
    )
  ) {
    const id = url.match(/\/api\/answers\/([^/]+)/)?.[1];
    return fetch("/api/workspaces/request", {
      method: "POST",
      signal: options.signal,
      headers: {
        "Content-Type": "application/json",
        "X-Access-Key": localStorage.getItem("tabletalk-key") || "",
      },
      body: JSON.stringify({
        sourceToken: active.sourceToken,
        path: url,
        method: options.method || "GET",
        payload:
          typeof options.body === "string"
            ? JSON.parse(options.body)
            : undefined,
        receipt: id ? answerReceipt(id) : undefined,
      }),
    });
  }
  return fetch(url, options);
}
