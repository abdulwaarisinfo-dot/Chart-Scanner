import { analyzeWithOpenAI } from "../src/lib/openai";

// ── helpers ───────────────────────────────────────────────────────────────

const FAKE_PAYLOAD = {
  bias: "Long",
  confidence: 72,
  summary: "Price broke above resistance on volume. Watch for a retest of the breakout level.",
  trend: "Uptrend with higher highs and higher lows",
  momentum: "Strong — RSI near 65",
  risk: "Volume declining on the last candle",
  patterns: ["Breakout", "Bull flag"],
  support: [{ price: 150.0, label: "Breakout level" }],
  resistance: [{ price: 162.5, label: "Prior swing high" }],
  invalidation: "Close below 148 on the daily",
  reasons: ["Clean breakout candle", "Volume confirms move", "Higher low structure intact"],
};

function makeResponse(payload: unknown) {
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    text: async () => "",
    json: async () => ({
      choices: [{ message: { content: JSON.stringify(payload) } }],
      usage: { prompt_tokens: 850, completion_tokens: 180, total_tokens: 1030 },
    }),
  } as unknown as Response;
}

function makeErrorResponse(status: number) {
  return {
    ok: false,
    status,
    statusText: `Status ${status}`,
    text: async () => `{"error":{"message":"mocked ${status}"}}`,
  } as unknown as Response;
}

// ── setup / teardown ──────────────────────────────────────────────────────

beforeEach(() => {
  process.env.OPENAI_API_KEY = "sk-test-key";
  process.env.OPENAI_MODEL = "gpt-4o";
  jest.useFakeTimers();
});

afterEach(() => {
  delete process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_MODEL;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

// ── request shape ─────────────────────────────────────────────────────────

test("sets detail: high on the image_url", async () => {
  global.fetch = jest.fn().mockResolvedValue(makeResponse(FAKE_PAYLOAD));
  await analyzeWithOpenAI("base64data", "image/png");

  const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body as string);
  const img = body.messages[1].content[0];
  expect(img.type).toBe("image_url");
  expect(img.image_url.detail).toBe("high");
  expect(img.image_url.url).toBe("data:image/png;base64,base64data");
});

test("passes AbortController signal to fetch", async () => {
  global.fetch = jest.fn().mockResolvedValue(makeResponse(FAKE_PAYLOAD));
  await analyzeWithOpenAI("base64data", "image/jpeg");

  const init = (global.fetch as jest.Mock).mock.calls[0][1] as RequestInit;
  expect(init.signal).toBeInstanceOf(AbortSignal);
});

test("throws timeout error when AbortController fires", async () => {
  // The abort timer is registered synchronously before the first await,
  // so jest.runAllTimers() (sync) fires it reliably.
  global.fetch = jest.fn().mockImplementation(
    (_url: string, { signal }: RequestInit) =>
      new Promise((_resolve, reject) => {
        (signal as AbortSignal).addEventListener("abort", () => {
          const e = new Error("aborted");
          e.name = "AbortError";
          reject(e);
        });
      })
  );

  const promise = analyzeWithOpenAI("base64data", "image/jpeg");
  jest.runAllTimers();
  await expect(promise).rejects.toThrow("timed out after 30s");
});

test("sets response_format to json_object", async () => {
  global.fetch = jest.fn().mockResolvedValue(makeResponse(FAKE_PAYLOAD));
  await analyzeWithOpenAI("base64data", "image/jpeg");

  const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body as string);
  expect(body.response_format).toEqual({ type: "json_object" });
});

// ── retry logic ───────────────────────────────────────────────────────────
// The sleep() timer is registered only after the first fetch resolves, so
// we must attach the rejection handler BEFORE advancing timers to avoid
// an unhandled-rejection warning that Jest turns into a test failure.
// Pattern: const assertion = expect(p).rejects…; advance; await assertion.

test("retries on 429 and succeeds on the second attempt", async () => {
  global.fetch = jest.fn()
    .mockResolvedValueOnce(makeErrorResponse(429))
    .mockResolvedValueOnce(makeResponse(FAKE_PAYLOAD));

  const result = await (async () => {
    const p = analyzeWithOpenAI("base64data", "image/jpeg");
    await jest.runAllTimersAsync();
    return p;
  })();

  expect((global.fetch as jest.Mock)).toHaveBeenCalledTimes(2);
  expect(result.bias).toBe("Long");
});

test("retries on 503 and succeeds on the second attempt", async () => {
  global.fetch = jest.fn()
    .mockResolvedValueOnce(makeErrorResponse(503))
    .mockResolvedValueOnce(makeResponse(FAKE_PAYLOAD));

  const result = await (async () => {
    const p = analyzeWithOpenAI("base64data", "image/jpeg");
    await jest.runAllTimersAsync();
    return p;
  })();

  expect((global.fetch as jest.Mock)).toHaveBeenCalledTimes(2);
  expect(result.provider).toBe("openai");
});

test("throws after exhausting MAX_RETRIES on persistent 429", async () => {
  global.fetch = jest.fn().mockResolvedValue(makeErrorResponse(429));

  const p = analyzeWithOpenAI("base64data", "image/jpeg");
  // Attach rejection handler before advancing so the rejection is never unhandled
  const assertion = expect(p).rejects.toThrow("OpenAI API error 429");
  await jest.runAllTimersAsync();
  await assertion;

  // 1 initial attempt + 2 retries = 3 total calls
  expect((global.fetch as jest.Mock)).toHaveBeenCalledTimes(3);
});

test("does NOT retry on 401 (bad key) — single call, immediate throw", async () => {
  global.fetch = jest.fn().mockResolvedValue(makeErrorResponse(401));

  // 401 throws immediately with no sleep, so no timer advancing needed
  await expect(analyzeWithOpenAI("base64data", "image/jpeg")).rejects.toThrow("OpenAI API error 401");
  expect((global.fetch as jest.Mock)).toHaveBeenCalledTimes(1);
});

test("does NOT retry on 400 (bad request) — single call, immediate throw", async () => {
  global.fetch = jest.fn().mockResolvedValue(makeErrorResponse(400));

  await expect(analyzeWithOpenAI("base64data", "image/jpeg")).rejects.toThrow("OpenAI API error 400");
  expect((global.fetch as jest.Mock)).toHaveBeenCalledTimes(1);
});

// ── token logging ─────────────────────────────────────────────────────────

test("logs token counts and estimated cost", async () => {
  global.fetch = jest.fn().mockResolvedValue(makeResponse(FAKE_PAYLOAD));
  const spy = jest.spyOn(console, "log").mockImplementation(() => {});

  await analyzeWithOpenAI("base64data", "image/jpeg");

  expect(spy).toHaveBeenCalledWith(expect.stringContaining("prompt: 850"));
  expect(spy).toHaveBeenCalledWith(expect.stringContaining("completion: 180"));
  expect(spy).toHaveBeenCalledWith(expect.stringContaining("total: 1030"));
  expect(spy).toHaveBeenCalledWith(expect.stringContaining("est. cost: $"));
});

// ── validator pass-through ────────────────────────────────────────────────

test("result carries provider=openai and model from env", async () => {
  global.fetch = jest.fn().mockResolvedValue(makeResponse(FAKE_PAYLOAD));
  const result = await analyzeWithOpenAI("base64data", "image/jpeg");
  expect(result.provider).toBe("openai");
  expect(result.model).toBe("gpt-4o");
});

test("caps confidence at 85 via validator", async () => {
  global.fetch = jest.fn().mockResolvedValue(makeResponse({ ...FAKE_PAYLOAD, confidence: 99 }));
  const result = await analyzeWithOpenAI("base64data", "image/jpeg");
  expect(result.confidence).toBe(85);
});

test("forces Hold when confidence is below 40", async () => {
  global.fetch = jest.fn().mockResolvedValue(makeResponse({ ...FAKE_PAYLOAD, bias: "Short", confidence: 25 }));
  const result = await analyzeWithOpenAI("base64data", "image/jpeg");
  expect(result.bias).toBe("Hold");
});

test("strips JSON fences if model wraps response", async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    text: async () => "",
    json: async () => ({
      choices: [{ message: { content: "```json\n" + JSON.stringify(FAKE_PAYLOAD) + "\n```" } }],
      usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
    }),
  } as unknown as Response);

  const result = await analyzeWithOpenAI("base64data", "image/jpeg");
  expect(result.bias).toBe("Long");
});

// ── error paths ───────────────────────────────────────────────────────────

test("throws when OPENAI_API_KEY is missing", async () => {
  delete process.env.OPENAI_API_KEY;
  await expect(analyzeWithOpenAI("base64data", "image/jpeg")).rejects.toThrow("OPENAI_API_KEY is not set");
});

test("throws when choices array is empty", async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    text: async () => "",
    json: async () => ({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 0, total_tokens: 100 } }),
  } as unknown as Response);

  await expect(analyzeWithOpenAI("base64data", "image/jpeg")).rejects.toThrow("Empty response from OpenAI");
});
