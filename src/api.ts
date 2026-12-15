export const headers = () => ({
  "X-Access-Key": localStorage.getItem("tabletalk-key") || "",
});
export async function api<T = any>(
  url: string,
  options?: RequestInit,
): Promise<T> {
  const r = await fetch(url, {
    ...options,
    headers: {
      ...headers(),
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
  const r = await fetch(url, { headers: headers() });
  if (!r.ok) throw new Error("Download failed. Please try again.");
  const blob = await r.blob();
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}
