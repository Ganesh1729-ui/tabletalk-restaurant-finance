import { answerReceipt } from "./history";
import { request } from "./workspace";
export const headers = (url = "") => ({
  "X-Access-Key": localStorage.getItem("tabletalk-key") || "",
  ...(url.match(/\/api\/answers\/([^/]+)/)?.[1] &&
  answerReceipt(url.match(/\/api\/answers\/([^/]+)/)![1])
    ? {
        "X-Answer-Receipt": answerReceipt(
          url.match(/\/api\/answers\/([^/]+)/)![1],
        )!,
      }
    : {}),
});
export async function api<T = any>(
  url: string,
  options?: RequestInit,
): Promise<T> {
  const r = await request(url, {
    ...options,
    headers: {
      ...headers(url),
      ...(options?.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...options?.headers,
    },
  });
  if (!r.ok) {
    let error = "Could not connect. Please try again.";
    try {
      error = (await r.json()).error || error;
    } catch {}
    throw new Error(error);
  }
  return r.json();
}
export async function download(url: string, name: string) {
  const r = await request(url, { headers: headers(url) });
  if (!r.ok) throw new Error("Download failed. Please try again.");
  const blob = await r.blob();
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}
