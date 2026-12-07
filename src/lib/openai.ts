import { validateAnalysis } from "./validator";
import { SYSTEM_PROMPT, USER_PROMPT } from "./prompt";
import type { AnalysisResult } from "@/types/analysis";

// gpt-4o is the current recommended vision model as of the last docs check.
// If OpenAI releases a newer default, override with OPENAI_MODEL in .env.local.
const MODEL = process.env.OPENAI_MODEL ?? "gpt-4o";
const API_URL = "https://api.openai.com/v1/chat/completions";

// 30 s is generous but bounded — OpenAI vision calls on large charts can be slow.
const TIMEOUT_MS = 30_000;

// 429 (rate limit) and 5xx (server errors) are retried with exponential back-off.
// Other 4xx (bad key, quota, bad request) fail immediately.
const MAX_RETRIES = 2;

// Pricing as of gpt-4o list rates — verify at platform.openai.com/pricing before
// using these for billing. Input cost includes image tokens.
const PRICE_PER_M_INPUT = 2.5;   // USD
const PRICE_PER_M_OUTPUT = 10.0; // USD

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function analyzeWithOpenAI(imageBase64: string, mimeType: string): Promise<AnalysisResult> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY is not set");

  const body = {
    model: MODEL,
    max_tokens: 1024,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: [
          {
            type: "image_url",
            image_url: {
              url: `data:${mimeType};base64,${imageBase64}`,
              // "high" tiles the image at up to 2048×2048 for better axis/candle resolution.
              // "low" is fixed 512×512 (85 tokens) — too coarse for chart reading.
              detail: "high",
            },
          },
          { type: "text", text: USER_PROMPT },
        ],
      },
    ],
  };

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      await sleep(2 ** attempt * 1_000); // 2 s, 4 s
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    let res: Response;
    try {
      res = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(`OpenAI request timed out after ${TIMEOUT_MS / 1_000}s`);
      }
      throw err;
    }
    clearTimeout(timer);

    // Retryable: rate limit or server error
    if (res.status === 429 || res.status >= 500) {
      const text = await res.text().catch(() => res.statusText);
      lastError = new Error(`OpenAI API error ${res.status}: ${text}`);
      if (attempt < MAX_RETRIES) continue;
      throw lastError;
    }

    // Non-retryable client errors (401 bad key, 402 quota, 400 bad request, etc.)
    if (!res.ok) {
      const text = await res.text().catch(() => res.statusText);
      throw new Error(`OpenAI API error ${res.status}: ${text}`);
    }

    const data = await res.json();

    if (data.usage) {
      const { prompt_tokens, completion_tokens, total_tokens } = data.usage;
      const inputCost = (prompt_tokens / 1_000_000) * PRICE_PER_M_INPUT;
      const outputCost = (completion_tokens / 1_000_000) * PRICE_PER_M_OUTPUT;
      console.log(
        `[chart-scanner] OpenAI — model: ${MODEL}` +
          ` | prompt: ${prompt_tokens} | completion: ${completion_tokens}` +
          ` | total: ${total_tokens} | est. cost: $${(inputCost + outputCost).toFixed(5)}`
      );
    }

    const content: string = data?.choices?.[0]?.message?.content ?? "";
    if (!content) throw new Error("Empty response from OpenAI");

    const json = extractJson(content);
    return validateAnalysis(json, "openai", MODEL);
  }

  throw lastError ?? new Error("OpenAI request failed after retries");
}

function extractJson(text: string): unknown {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("No JSON found in OpenAI response");
  return JSON.parse(match[0]);
}
