import { test } from "node:test";
import assert from "node:assert/strict";
import { generateJson, aiStatus } from "../server/providers.ts";
test("rate-limited providers use local fallback and are not retried during cooldown", async () => {
  const old = {
    provider: process.env.AI_PROVIDER,
    key: process.env.GEMINI_API_KEY,
  };
  const original = globalThis.fetch;
  let calls = 0;
  process.env.AI_PROVIDER = "gemini";
  process.env.GEMINI_API_KEY = "test-placeholder";
  globalThis.fetch = async () => {
    calls++;
    return new Response("{}", { status: 429 });
  };
  try {
    assert.equal(await generateJson("Return JSON", "test"), undefined);
    assert.equal(calls, 1);
    assert.equal(aiStatus().configured[0].status, "rate_limited");
    assert.equal(await generateJson("Return JSON", "test again"), undefined);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = original;
    if (old.provider === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = old.provider;
    if (old.key === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = old.key;
  }
});
test("paid OpenRouter model IDs cannot be selected accidentally", async () => {
  const old = {
    provider: process.env.AI_PROVIDER,
    key: process.env.OPENROUTER_API_KEY,
    model: process.env.OPENROUTER_MODEL,
  };
  const original = globalThis.fetch;
  let calls = 0;
  process.env.AI_PROVIDER = "openrouter";
  process.env.OPENROUTER_API_KEY = "test-placeholder";
  process.env.OPENROUTER_MODEL = "a-paid-model";
  globalThis.fetch = async () => {
    calls++;
    return new Response("{}");
  };
  try {
    assert.equal(await generateJson("Return JSON", "test"), undefined);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = original;
    for (const [env, value] of [
      ["AI_PROVIDER", old.provider],
      ["OPENROUTER_API_KEY", old.key],
      ["OPENROUTER_MODEL", old.model],
    ]) {
      if (value === undefined) delete process.env[env!];
      else process.env[env!] = value;
    }
  }
});
