import "dotenv/config";
import fs from "node:fs/promises";
import { generateJson, aiStatus } from "../server/providers.ts";
import { transcribe } from "../server/voice.ts";
const results: Record<string, unknown>[] = [];
for (const provider of ["gemini", "groq", "openrouter"]) {
  process.env.AI_PROVIDER = provider;
  const result = await generateJson(
    "Return only JSON with the single key intent. For a question about unpaid vendors, intent must be vendors. Do not calculate any numbers.",
    "Which suppliers still need to be paid?",
  );
  const ok = !!result && JSON.parse(result.text).intent === "vendors";
  results.push({
    provider,
    model: result?.model || aiStatus().configured[0]?.model,
    passed: ok,
    status: aiStatus().configured[0]?.status,
  });
  console.log(
    `${ok ? "PASS" : "UNAVAILABLE"} ${provider}: ${aiStatus().configured[0]?.model}`,
  );
}
try {
  const audio = await fs.readFile("runtime/test-question.wav");
  const transcript = await transcribe(audio, "test-question.wav", "audio/wav");
  const passed = /outlet|best|month/i.test(transcript);
  results.push({ feature: "voice-transcription", passed, transcript });
  console.log(
    `${passed ? "PASS" : "FAIL"} real audio transcription: ${transcript}`,
  );
} catch (e) {
  results.push({
    feature: "voice-transcription",
    passed: false,
    reason: (e as Error).message,
  });
  console.log("Voice transcription not verified");
}
await fs.writeFile(
  "docs/provider-checks.json",
  JSON.stringify({ checkedAt: new Date().toISOString(), results }, null, 2),
);
