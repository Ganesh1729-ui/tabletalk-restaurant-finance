import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";

let instance = 0;
async function setup(t: TestContext, fetchMock: typeof fetch) {
  // Each scenario starts with a fresh provider cache and daily budget.
  const env = process.env;
  process.env = {
    ...env,
    AI_PROVIDER: "auto",
    AI_DAILY_REQUEST_LIMIT: "100",
    GEMINI_API_KEY: "test-placeholder",
    GEMINI_MODEL: "gemini-3.5-flash-lite",
    GROQ_API_KEY: "test-placeholder",
    GROQ_MODEL: "openai/gpt-oss-120b",
    OPENROUTER_API_KEY: "test-placeholder",
    OPENROUTER_MODEL: "openrouter/free",
  };
  t.after(() => {
    process.env = env;
  });
  t.mock.method(globalThis, "fetch", fetchMock);
  return import(`../server/providers.ts?test=${instance++}`) as Promise<
    typeof import("../server/providers.ts")
  >;
}

function gemini(content: string) {
  return Response.json({
    candidates: [
      {
        content: {
          parts: [{ thought: true, text: "private" }, { text: content }],
        },
      },
    ],
  });
}
function completion(content: string, model?: string) {
  return Response.json({ choices: [{ message: { content } }], model });
}

test("rate-limited providers use local fallback and respect the cooldown", async (t) => {
  let calls = 0;
  const { generateJson, aiStatus } = await setup(t, async () => {
    calls++;
    return new Response("{}", {
      status: 429,
      headers: { "retry-after": "120" },
    });
  });
  process.env.AI_PROVIDER = "gemini";
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  assert.equal(await generateJson("Return JSON", "test"), undefined);
  assert.equal(aiStatus().configured[0].status, "rate_limited");
  now += 65000;
  assert.equal(await generateJson("Return JSON", "test again"), undefined);
  assert.equal(calls, 1);
  now += 60000;
  assert.equal(aiStatus().configured[0].status, "ready");
  await generateJson("Return JSON", "retry");
  assert.equal(calls, 2);
});

test("paid model IDs and local mode do not advertise or call an API", async (t) => {
  let calls = 0;
  const { generateJson, aiStatus } = await setup(t, async () => {
    calls++;
    return new Response("{}");
  });
  process.env.OPENROUTER_MODEL = "a-paid-model";
  process.env.GEMINI_MODEL = "unlisted";
  for (const mode of ["openrouter", "gemini", "local"]) {
    process.env.AI_PROVIDER = mode;
    assert.equal(await generateJson("Return JSON", "test"), undefined);
    assert.deepEqual(aiStatus().configured, []);
  }
  assert.equal(calls, 0);
});

test("chat retries a wrong response shape, preserves temperature and leaves planning deterministic", async (t) => {
  const temperatures: number[] = [];
  const { generateJson, aiStatus } = await setup(t, async (_, init) => {
    const body = JSON.parse(String(init?.body));
    temperatures.push(body.generationConfig?.temperature ?? body.temperature);
    if (temperatures.length === 1) return gemini('{"wrong":1}');
    if (temperatures.length === 2) return completion('{"reply":"Welcome!"}');
    return gemini('{"intent":"sales"}');
  });
  const reply = await generateJson("Return JSON", "hi", {
    temperature: 0.4,
    validate: (text) => typeof JSON.parse(text).reply === "string",
  });
  assert.equal(reply?.provider, "groq");
  assert.equal(reply?.text, '{"reply":"Welcome!"}');
  assert.equal(aiStatus().lastUsed, "groq");
  const plan = await generateJson("Plan JSON", "net sales");
  assert.equal(plan?.provider, "gemini");
  assert.equal(plan?.text, '{"intent":"sales"}');
  assert.equal(aiStatus().lastUsed, "gemini");
  assert.deepEqual(temperatures, [0.4, 0.4, 0]);
});

test("malformed generations fall through and report the actual routed model", async (t) => {
  const replies = [
    gemini("{broken"),
    completion("null"),
    completion('{"reply":"Hi"}', "example/free-model:free"),
    gemini('{"reply":"Next"}'),
  ];
  const { generateJson } = await setup(t, async () => replies.shift()!);
  const first = await generateJson("Return JSON", "hi");
  assert.equal(first?.provider, "openrouter");
  assert.equal(first?.model, "example/free-model:free");
  assert.equal(
    (await generateJson("Return JSON", "hello"))?.provider,
    "gemini",
  );
});

test("the daily cap counts each provider attempt exactly once", async (t) => {
  let calls = 0;
  const { generateJson } = await setup(t, async () => {
    calls++;
    return new Response("{}", { status: 503 });
  });
  process.env.AI_DAILY_REQUEST_LIMIT = "2";
  assert.equal(
    await generateJson("Return JSON", "test", { deadline: Date.now() - 1 }),
    undefined,
  );
  assert.equal(calls, 0);
  assert.equal(await generateJson("Return JSON", "test"), undefined);
  assert.equal(await generateJson("Return JSON", "test"), undefined);
  assert.equal(calls, 2);
});

test("fallback shares a deadline even if the first request runs out of time", async (t) => {
  let calls = 0;
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const { generateJson } = await setup(t, async () => {
    calls++;
    now += 2000;
    throw new Error("Timeout");
  });
  assert.equal(
    await generateJson("Return JSON", "hi", { deadline: now + 2000 }),
    undefined,
  );
  assert.equal(calls, 1);
});
