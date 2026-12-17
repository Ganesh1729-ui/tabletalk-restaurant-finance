/** Only server code imports this module. No credentials are returned to the UI. */
type Provider = "gemini" | "groq" | "openrouter";
type Config = { provider: Provider; model: string };
type State = Config & {
  status: "ready" | "ok" | "rate_limited" | "auth_failed" | "unavailable";
  retryAt: number;
};
const state = new Map<Provider, State>();
let lastUsed: Provider | null = null;
const geminiModels = new Set([
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.1-flash-lite-preview",
]);
export function configuredProviders(): Config[] {
  const providers: Config[] = [];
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
  // Only advertise models that the free-tier guards allow us to call.
  return providers.filter(({ provider, model }) => {
    if (preference !== "auto" && preference !== provider) return false;
    if (provider === "openrouter")
      return model === "openrouter/free" || model.endsWith(":free");
    return provider !== "gemini" || geminiModels.has(model);
  });
}
function providerState({ provider, model }: Config) {
  const saved = state.get(provider);
  if (saved?.model === model && (!saved.retryAt || saved.retryAt > Date.now()))
    return saved;
}
export const aiStatus = () => ({
  configured: configuredProviders().map((p) => ({
    ...p,
    status: providerState(p)?.status || "ready",
  })),
  lastUsed,
  localFallback: true,
});
export const voiceReady = () =>
  !!(process.env.GROQ_API_KEY || process.env.GEMINI_API_KEY);
let day = "",
  requests = 0;
function reserveRequest() {
  const today = new Date().toISOString().slice(0, 10);
  if (day !== today) {
    day = today;
    requests = 0;
  }
  const limit = Number(process.env.AI_DAILY_REQUEST_LIMIT || 100);
  if (requests >= (Number.isSafeInteger(limit) ? limit : 100)) return false;
  requests++;
  return true;
}
function rateLimitDelay(response: Response) {
  const value = response.headers.get("retry-after");
  if (!value) return 60000;
  const ms = /^\d+$/.test(value)
    ? Number(value) * 1000
    : Date.parse(value) - Date.now();
  return Number.isFinite(ms) && ms > 0 ? ms : 60000;
}

export async function generateJson(
  system: string,
  question: string,
  options: {
    deadline?: number;
    temperature?: number;
    validate?: (text: string) => boolean;
  } = {},
): Promise<(Config & { text: string }) | undefined> {
  const { deadline = Date.now() + 35000, temperature = 0, validate } = options;
  const providers = configuredProviders().filter(
    (p) => !providerState(p)?.retryAt,
  );
  for (const [i, config] of providers.entries()) {
    // Another in-flight question may have just triggered a cooldown.
    if (providerState(config)?.retryAt) continue;
    const remaining = deadline - Date.now();
    if (remaining <= 0 || !reserveRequest()) return;
    // Give a slow first provider a fair share, leaving time to try the rest.
    const signal = AbortSignal.timeout(
      Math.max(
        1,
        Math.min(15000, Math.floor(remaining / (providers.length - i))),
      ),
    );
    try {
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
            signal,
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: system }] },
              contents: [{ role: "user", parts: [{ text: question }] }],
              generationConfig: {
                temperature,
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
            signal,
            body: JSON.stringify({
              model: config.model,
              temperature,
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
        await response.body?.cancel().catch(() => {});
        // Invalid output or oversized input can be specific to this prompt.
        if ([400, 413, 422].includes(response.status)) continue;
        state.set(config.provider, {
          ...config,
          status:
            response.status === 429
              ? "rate_limited"
              : [401, 403].includes(response.status)
                ? "auth_failed"
                : "unavailable",
          retryAt:
            Date.now() +
            (response.status === 429
              ? rateLimitDelay(response)
              : response.status >= 500
                ? 30000
                : 300000),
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
      if (typeof text !== "string" || !text.trim()) continue;
      // One malformed generation should not disable the provider for future questions.
      try {
        const decoded = JSON.parse(text);
        if (!decoded || typeof decoded !== "object" || Array.isArray(decoded))
          continue;
        if (validate && !validate(text)) continue;
      } catch {
        continue;
      }
      lastUsed = config.provider;
      state.set(config.provider, { ...config, status: "ok", retryAt: 0 });
      // The free OpenRouter endpoint selects a specific model per request.
      const model =
        config.provider === "openrouter" &&
        typeof body.model === "string" &&
        body.model
          ? body.model
          : config.model;
      return { text, provider: config.provider, model };
    } catch {
      state.set(config.provider, {
        ...config,
        status: "unavailable",
        retryAt: Date.now() + 60000,
      });
    }
  }
}
