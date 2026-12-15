import { voiceReady } from "./providers.ts";
export async function transcribe(
  bytes: Uint8Array,
  filename: string,
  type: string,
): Promise<string> {
  if (!voiceReady())
    throw new Error(
      "Voice needs a Gemini or Groq API key on the server. You can type your question now.",
    );
  if (bytes.byteLength > 20 * 1024 * 1024)
    throw new Error("Audio must be smaller than 20 MB.");
  if (process.env.GROQ_API_KEY) {
    try {
      const form = new FormData();
      form.set(
        "model",
        process.env.GROQ_TRANSCRIPTION_MODEL || "whisper-large-v3-turbo",
      );
      form.set(
        "file",
        new Blob([bytes as unknown as BlobPart], { type }),
        filename,
      );
      form.set("response_format", "json");
      const r = await fetch(
        "https://api.groq.com/openai/v1/audio/transcriptions",
        {
          method: "POST",
          headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
          body: form,
          signal: AbortSignal.timeout(30000),
        },
      );
      if (r.ok) {
        const b = await r.json();
        if (String(b.text || "").trim()) return String(b.text).trim();
      }
    } catch {
      /* Try Gemini once without rotating keys. */
    }
  }
  if (process.env.GEMINI_API_KEY) {
    try {
      const mime = type.split(";")[0] || "audio/webm";
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL || "gemini-3.5-flash-lite"}:generateContent`,
        {
          method: "POST",
          headers: {
            "x-goog-api-key": process.env.GEMINI_API_KEY,
            "Content-Type": "application/json",
          },
          signal: AbortSignal.timeout(30000),
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: "Transcribe only the spoken question faithfully. Return just the transcript without answering it. If there is no clear speech, return an empty string.",
                  },
                  {
                    inlineData: {
                      mimeType: mime,
                      data: Buffer.from(bytes).toString("base64"),
                    },
                  },
                ],
              },
            ],
            generationConfig: { temperature: 0, maxOutputTokens: 1024 },
          }),
        },
      );
      if (r.ok) {
        const b = await r.json();
        const text = b.candidates?.[0]?.content?.parts
          ?.filter((p: any) => !p.thought)
          .map((p: any) => p.text || "")
          .join("")
          .trim();
        if (text) return text;
      }
    } catch {
      /* Return a sanitized, actionable error below. */
    }
  }
  throw new Error(
    "Voice providers are unavailable or their free quota is exhausted. Please try again later or type your question.",
  );
}
