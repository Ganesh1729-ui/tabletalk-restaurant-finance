/** Only server code imports this module. No credentials are returned to the UI. */
type Provider = "gemini" | "groq" | "openrouter";
type State = {
  provider: Provider;
  model: string;
  status: "ready" | "ok" | "rate_limited" | "auth_failed" | "unavailable";
  retryAt: number;
};
const state = new Map<Provider, State>();
export function configuredProviders(): { provider: Provider; model: string }[] {
  const providers: { provider: Provider; model: string }[] = [];
  if (process.env.GEMINI_API_KEY)
    providers.push({
      provider: "gemini",
      model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
    });
  if (process.env.GROQ_API_KEY)
    providers.push({
      provider: "groq",
      model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
    });
  if (process.env.OPENROUTER_API_KEY)
    providers.push({
      provider: "openrouter",
      model: process.env.OPENROUTER_MODEL || "openrouter/free",
    });
  const preference = process.env.AI_PROVIDER || "auto";
  return preference === "local"
    ? []
    : preference === "auto"
      ? providers
      : providers.filter((p) => p.provider === preference);
}
export const aiStatus = () => ({
  configured: configuredProviders().map((p) => ({
    ...p,
    status: state.get(p.provider)?.status || "ready",
  })),
  lastUsed:
    [...state.values()].filter((p) => p.status === "ok").at(-1)?.provider ||
    null,
  localFallback: true,
});
export const voiceReady = () =>
  !!(process.env.GROQ_API_KEY || process.env.GEMINI_API_KEY);
let day = "",
  requests = 0;
export async function generateJson(
  system: string,
  question: string,
  options: { deadline?: number } = {},
): Promise<{ text: string; provider: Provider; model: string } | undefined> {
  const today = new Date().toISOString().slice(0, 10);
  if (day !== today) {
    day = today;
    requests = 0;
  }
  const limit = Number(process.env.AI_DAILY_REQUEST_LIMIT) || 100;
  if (requests >= limit) return;
  for (const config of configuredProviders()) {
    if (options.deadline && Date.now() >= options.deadline) return;
    if ((state.get(config.provider)?.retryAt || 0) > Date.now()) continue;
    if (
      config.provider === "openrouter" &&
      config.model !== "openrouter/free" &&
      !config.model.endsWith(":free")
    )
      continue;
    if (
      config.provider === "gemini" &&
      ![
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
        "gemini-3.1-flash-lite-preview",
      ].includes(config.model)
    )
      continue;
    try {
      requests++;
      let response: Response;
      if (config.provider === "gemini")
        response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${config.model}:generateContent`,
          {
            method: "POST",
            headers: {
              "x-goog-api-key": process.env.GEMINI_API_KEY!,
              "Content-Type": "application/json",
            },
            signal: AbortSignal.timeout(
              Math.max(
                1,
                Math.min(
                  15000,
                  (options.deadline || Date.now() + 15000) - Date.now(),
                ),
              ),
            ),
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: system }] },
              contents: [{ role: "user", parts: [{ text: question }] }],
              generationConfig: {
                temperature: 0,
                responseMimeType: "application/json",
                maxOutputTokens: 4096,
              },
            }),
          },
        );
      else {
        const groq = config.provider === "groq";
        response = await fetch(
          groq
            ? "https://api.groq.com/openai/v1/chat/completions"
            : "https://openrouter.ai/api/v1/chat/completions",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${groq ? process.env.GROQ_API_KEY : process.env.OPENROUTER_API_KEY}`,
              "Content-Type": "application/json",
              ...(groq ? {} : { "X-Title": "TableTalk Restaurant Finance" }),
            },
            signal: AbortSignal.timeout(
              Math.max(
                1,
                Math.min(
                  15000,
                  (options.deadline || Date.now() + 15000) - Date.now(),
                ),
              ),
            ),
            body: JSON.stringify({
              model: config.model,
              temperature: 0,
              response_format: { type: "json_object" },
              ...(groq
                ? {
                    max_completion_tokens: 4096,
                    ...(config.model.includes("gpt-oss")
                      ? { reasoning_effort: "low" }
                      : {}),
                  }
                : { max_tokens: 2048, provider: { require_parameters: true } }),
              messages: [
                { role: "system", content: system },
                { role: "user", content: question },
              ],
            }),
          },
        );
      }
      if (!response.ok) {
        state.set(config.provider, {
          ...config,
          status:
            response.status === 429
              ? "rate_limited"
              : [401, 403].includes(response.status)
                ? "auth_failed"
                : "unavailable",
          retryAt: Date.now() + (response.status === 429 ? 60000 : 300000),
        });
        continue;
      }
      const body = await response.json();
      const text =
        config.provider === "gemini"
          ? body.candidates?.[0]?.content?.parts
              ?.filter((p: any) => !p.thought)
              .map((p: any) => p.text || "")
              .join("")
          : body.choices?.[0]?.message?.content;
      if (!text) throw new Error("Empty model response");
      JSON.parse(text);
      state.set(config.provider, { ...config, status: "ok", retryAt: 0 });
      return { text, provider: config.provider, model: config.model };
    } catch {
      state.set(config.provider, {
        ...config,
        status: "unavailable",
        retryAt: Date.now() + 60000,
      });
    }
  }
}
