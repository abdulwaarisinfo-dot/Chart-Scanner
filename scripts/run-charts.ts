/**
 * scripts/run-charts.ts
 *
 * Accuracy harness: reads a folder of chart images + labels.csv, calls the
 * configured AI provider for each, writes results to results/<provider>-YYYY-MM-DD.json,
 * and prints hit rate / Hold rate / always-Long baseline / total tokens.
 *
 * Usage:
 *   node --experimental-strip-types scripts/run-charts.ts \
 *     --provider openai|claude|gemini \
 *     --folder sample-charts \
 *     [--mock]
 *
 * labels.csv format (header required):
 *   file,outcome
 *   chart1.png,up
 *   chart2.png,down
 *   chart3.png,flat
 *
 * outcome → expected bias mapping:
 *   up   → Long
 *   down → Short
 *   flat → Hold
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// ─── Types ────────────────────────────────────────────────────────────────────

type Bias = "Long" | "Short" | "Hold";
type Provider = "openai" | "claude" | "gemini";
type Outcome = "up" | "down" | "flat";
type AllowedMime = "image/jpeg" | "image/png" | "image/webp";

interface CallResult {
  file: string;
  outcome: Outcome;
  expectedBias: Bias;
  bias: Bias;
  confidence: number;
  summary: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  hit: boolean | null; // null = Hold call, not counted in directional hit rate
}

interface RunRecord {
  provider: Provider;
  runAt: string;
  results: CallResult[];
  stats: {
    total: number;
    directionalCalls: number;
    hits: number;
    hitRate: number | null;
    holdCount: number;
    holdRate: number;
    alwaysLongBaseline: number;
    totalTokens: number;
  };
}

// ─── Inlined prompt (mirrors src/lib/prompt.ts) ───────────────────────────────

const SYSTEM_PROMPT =
  "You are a technical-analysis assistant. Your only job is to read price charts and return structured JSON. Never give financial advice. Never claim certainty.";

const USER_PROMPT = `Analyze the price chart in the image. Reply with ONLY valid JSON — no markdown, no code fences, no commentary.

Required shape:
{
  "bias": "Long" | "Short" | "Hold",
  "confidence": 0-85,
  "summary": "Two plain sentences.",
  "trend": "Description of the trend direction.",
  "momentum": "Description of momentum (RSI, MACD visible or inferred).",
  "risk": "Key risk visible on this chart.",
  "patterns": ["pattern name", ...],
  "support": [{"price": 123.45, "label": "Recent low"}, ...],
  "resistance": [{"price": 130.00, "label": "Prior high"}, ...],
  "invalidation": "This read is wrong if price closes below/above X.",
  "reasons": ["Visible reason 1", "Visible reason 2", ...]
}

Rules:
- If the image is not a price chart, set bias to "Hold", confidence to 0, and explain in summary.
- Only include support/resistance levels visible on the chart. Omit the field if none are visible.
- Keep confidence honest. Ambiguous charts should be 25-45.
- reasons must reference things actually visible in the image.`;

// ─── Inlined validator (mirrors src/lib/validator.ts) ─────────────────────────

const VALID_BIASES: Bias[] = ["Long", "Short", "Hold"];

function validateAnalysis(
  raw: unknown,
  provider: string,
  model: string
): { bias: Bias; confidence: number; summary: string; model: string } {
  if (!raw || typeof raw !== "object") throw new Error("Not an object");
  const r = raw as Record<string, unknown>;

  if (!VALID_BIASES.includes(r.bias as Bias))
    throw new Error(`Invalid bias: ${r.bias}`);
  if (typeof r.confidence !== "number")
    throw new Error("confidence must be a number");
  if (typeof r.summary !== "string" || !(r.summary as string).trim())
    throw new Error("summary missing");

  const confidence = Math.min(85, Math.max(0, Math.round(r.confidence)));
  const bias: Bias = confidence < 40 ? "Hold" : (r.bias as Bias);

  return {
    bias,
    confidence,
    summary: (r.summary as string).slice(0, 300),
    model,
  };
}

function extractJson(text: string): unknown {
  const stripped = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const match = stripped.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("No JSON object found in response");
  return JSON.parse(match[0]);
}

// ─── Image helpers ────────────────────────────────────────────────────────────

const MAGIC: [AllowedMime, number[][]][] = [
  ["image/jpeg", [[0xff, 0xd8, 0xff]]],
  ["image/png", [[0x89, 0x50, 0x4e, 0x47]]],
  ["image/webp", [[0x52, 0x49, 0x46, 0x46]]],
];

function detectMimeType(buf: Buffer): AllowedMime {
  for (const [mime, sigs] of MAGIC) {
    for (const sig of sigs) {
      if (sig.every((b, i) => buf[i] === b)) return mime;
    }
  }
  throw new Error("Unsupported image format (expected JPEG, PNG, or WebP)");
}

// ─── Provider: OpenAI ─────────────────────────────────────────────────────────

const OPENAI_MODEL = process.env.OPENAI_MODEL ?? "gpt-4o";
const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";
const OPENAI_TIMEOUT = 60_000;

async function callOpenAI(
  imageBase64: string,
  mimeType: AllowedMime
): Promise<{ bias: Bias; confidence: number; summary: string; model: string; promptTokens: number; completionTokens: number; totalTokens: number }> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY is not set");

  const body = {
    model: OPENAI_MODEL,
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
              detail: "high",
            },
          },
          { type: "text", text: USER_PROMPT },
        ],
      },
    ],
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OPENAI_TIMEOUT);

  let res: Response;
  try {
    res = await fetch(OPENAI_API_URL, {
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
    if (err instanceof Error && err.name === "AbortError")
      throw new Error("OpenAI request timed out");
    throw err;
  }
  clearTimeout(timer);

  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`OpenAI API error ${res.status}: ${text}`);
  }

  const data = await res.json();
  const usage = data.usage ?? {};
  const content: string = data?.choices?.[0]?.message?.content ?? "";
  if (!content) throw new Error("Empty response from OpenAI");

  const validated = validateAnalysis(extractJson(content), "openai", OPENAI_MODEL);
  return {
    ...validated,
    promptTokens: usage.prompt_tokens ?? 0,
    completionTokens: usage.completion_tokens ?? 0,
    totalTokens: usage.total_tokens ?? 0,
  };
}

// ─── Provider: Claude ─────────────────────────────────────────────────────────

const CLAUDE_MODEL = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5";

async function callClaude(
  imageBase64: string,
  mimeType: AllowedMime
): Promise<{ bias: Bias; confidence: number; summary: string; model: string; promptTokens: number; completionTokens: number; totalTokens: number }> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set");

  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  const msg = await client.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: {
              type: "base64",
              media_type: mimeType,
              data: imageBase64,
            },
          },
          { type: "text", text: USER_PROMPT },
        ],
      },
    ],
  });

  const content =
    msg.content[0]?.type === "text" ? msg.content[0].text : "";
  if (!content) throw new Error("Empty response from Claude");

  const validated = validateAnalysis(extractJson(content), "claude", CLAUDE_MODEL);
  return {
    ...validated,
    promptTokens: msg.usage.input_tokens,
    completionTokens: msg.usage.output_tokens,
    totalTokens: msg.usage.input_tokens + msg.usage.output_tokens,
  };
}

// ─── Provider: Gemini ─────────────────────────────────────────────────────────

const GEMINI_MODEL = process.env.GEMINI_MODEL ?? "gemini-1.5-flash";

async function callGemini(
  imageBase64: string,
  mimeType: AllowedMime
): Promise<{ bias: Bias; confidence: number; summary: string; model: string; promptTokens: number; completionTokens: number; totalTokens: number }> {
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not set");

  const { GoogleGenerativeAI } = await import("@google/generative-ai");
  const genai = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = genai.getGenerativeModel({
    model: GEMINI_MODEL,
    generationConfig: { responseMimeType: "application/json" },
  });

  const result = await model.generateContent([
    { text: SYSTEM_PROMPT + "\n\n" + USER_PROMPT },
    {
      inlineData: {
        mimeType,
        data: imageBase64,
      },
    },
  ]);

  const text =
    result.response.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  if (!text) throw new Error("Empty response from Gemini");

  const usage = result.response.usageMetadata;
  const validated = validateAnalysis(extractJson(text), "gemini", GEMINI_MODEL);
  return {
    ...validated,
    promptTokens: usage?.promptTokenCount ?? 0,
    completionTokens: usage?.candidatesTokenCount ?? 0,
    totalTokens: usage?.totalTokenCount ?? 0,
  };
}

// ─── Mock provider ────────────────────────────────────────────────────────────

// Rotating mock responses for deterministic demo output
const MOCK_RESPONSES: Array<{ bias: Bias; confidence: number; summary: string }> = [
  {
    bias: "Long",
    confidence: 72,
    summary:
      "Price broke above resistance on volume. Watch for a retest of the breakout level.",
  },
  {
    bias: "Short",
    confidence: 65,
    summary:
      "Bearish engulfing candle after a failed breakout attempt. Momentum is diverging.",
  },
  {
    bias: "Hold",
    confidence: 38,
    summary:
      "Choppy price action with no clear directional bias. Wait for a confirmed break.",
  },
];

async function callMock(
  _imageBase64: string,
  _mimeType: AllowedMime,
  index: number
): Promise<{ bias: Bias; confidence: number; summary: string; model: string; promptTokens: number; completionTokens: number; totalTokens: number }> {
  const r = MOCK_RESPONSES[index % MOCK_RESPONSES.length];
  return {
    ...r,
    model: "mock-v1",
    promptTokens: 850,
    completionTokens: 180,
    totalTokens: 1030,
  };
}

// ─── CSV parser ───────────────────────────────────────────────────────────────

interface LabelRow {
  file: string;
  outcome: Outcome;
}

function parseLabels(csvPath: string): LabelRow[] {
  const text = fs.readFileSync(csvPath, "utf8");
  const lines = text.trim().split(/\r?\n/);

  const header = lines[0].toLowerCase().split(",").map((h) => h.trim());
  const fileIdx = header.indexOf("file");
  const outcomeIdx = header.indexOf("outcome");
  if (fileIdx < 0 || outcomeIdx < 0)
    throw new Error(`labels.csv must have "file" and "outcome" columns; got: ${header.join(",")}`);

  const validOutcomes: Outcome[] = ["up", "down", "flat"];
  return lines.slice(1).map((line, i) => {
    const cols = line.split(",").map((c) => c.trim());
    const file = cols[fileIdx];
    const outcome = cols[outcomeIdx] as Outcome;
    if (!file) throw new Error(`Row ${i + 2}: empty file name`);
    if (!validOutcomes.includes(outcome))
      throw new Error(`Row ${i + 2}: invalid outcome "${outcome}" (expected up|down|flat)`);
    return { file, outcome };
  });
}

// ─── Outcome → expected bias ──────────────────────────────────────────────────

function expectedBias(outcome: Outcome): Bias {
  if (outcome === "up") return "Long";
  if (outcome === "down") return "Short";
  return "Hold";
}

// ─── Arg parser ───────────────────────────────────────────────────────────────

function parseArgs(): { provider: Provider; folder: string; mock: boolean } {
  const args = process.argv.slice(2);
  let provider: Provider = "openai";
  let folder = "sample-charts";
  let mock = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--provider" && args[i + 1]) {
      const p = args[++i].toLowerCase();
      if (p !== "openai" && p !== "claude" && p !== "gemini")
        throw new Error(`Unknown provider "${p}". Use openai | claude | gemini.`);
      provider = p as Provider;
    } else if (args[i] === "--folder" && args[i + 1]) {
      folder = args[++i];
    } else if (args[i] === "--mock") {
      mock = true;
    }
  }

  return { provider, folder, mock };
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const { provider, folder, mock } = parseArgs();

  const csvPath = path.join(folder, "labels.csv");
  if (!fs.existsSync(csvPath))
    throw new Error(`labels.csv not found at ${csvPath}`);

  const labels = parseLabels(csvPath);
  if (labels.length === 0) throw new Error("labels.csv has no data rows");

  console.log(
    `\n[chart-scanner] Running harness — provider: ${provider}${mock ? " (mock)" : ""}, charts: ${labels.length}\n`
  );

  const results: CallResult[] = [];

  for (let i = 0; i < labels.length; i++) {
    const { file, outcome } = labels[i];
    const imgPath = path.join(folder, file);

    if (!fs.existsSync(imgPath)) {
      console.error(`  [${i + 1}/${labels.length}] SKIP  ${file} — file not found`);
      continue;
    }

    const buf = fs.readFileSync(imgPath);
    const mimeType = detectMimeType(buf);
    const imageBase64 = buf.toString("base64");
    const exp = expectedBias(outcome);

    process.stdout.write(
      `  [${i + 1}/${labels.length}] ${file} (outcome=${outcome}, expect=${exp}) … `
    );

    let call: Awaited<ReturnType<typeof callOpenAI>>;
    try {
      if (mock) {
        call = await callMock(imageBase64, mimeType, i);
      } else if (provider === "openai") {
        call = await callOpenAI(imageBase64, mimeType);
      } else if (provider === "claude") {
        call = await callClaude(imageBase64, mimeType);
      } else {
        call = await callGemini(imageBase64, mimeType);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`ERROR — ${msg}`);
      continue;
    }

    const isDirectional = call.bias !== "Hold";
    const hit = isDirectional ? call.bias === exp : null;
    const hitLabel = hit === null ? "HOLD" : hit ? "HIT " : "MISS";

    console.log(
      `${hitLabel}  bias=${call.bias} conf=${call.confidence} tokens=${call.totalTokens}`
    );

    results.push({
      file,
      outcome,
      expectedBias: exp,
      bias: call.bias,
      confidence: call.confidence,
      summary: call.summary,
      model: call.model,
      promptTokens: call.promptTokens,
      completionTokens: call.completionTokens,
      totalTokens: call.totalTokens,
      hit,
    });
  }

  if (results.length === 0) {
    console.error("\nNo results to report.");
    process.exit(1);
  }

  // ── Stats ──────────────────────────────────────────────────────────────────

  const totalTokens = results.reduce((s, r) => s + r.totalTokens, 0);
  const holdCount = results.filter((r) => r.bias === "Hold").length;
  const holdRate = holdCount / results.length;

  const directional = results.filter((r) => r.hit !== null);
  const hits = directional.filter((r) => r.hit === true).length;
  const hitRate = directional.length > 0 ? hits / directional.length : null;

  const upCount = results.filter((r) => r.outcome === "up").length;
  const alwaysLongBaseline = results.length > 0 ? upCount / results.length : 0;

  const stats = {
    total: results.length,
    directionalCalls: directional.length,
    hits,
    hitRate: hitRate !== null ? Math.round(hitRate * 1000) / 10 : null,
    holdCount,
    holdRate: Math.round(holdRate * 1000) / 10,
    alwaysLongBaseline: Math.round(alwaysLongBaseline * 1000) / 10,
    totalTokens,
  };

  // ── Print summary ──────────────────────────────────────────────────────────

  console.log("\n──────────────────────────────────────────");
  console.log(" RESULTS");
  console.log("──────────────────────────────────────────");
  console.log(` Total charts      : ${stats.total}`);
  console.log(
    ` Directional calls : ${stats.directionalCalls} (Long/Short, non-Hold)`
  );
  console.log(
    ` Hit rate          : ${stats.hitRate !== null ? stats.hitRate + "%" : "N/A — all Hold"}`
  );
  console.log(` Hold rate         : ${stats.holdRate}%`);
  console.log(` Always-Long base  : ${stats.alwaysLongBaseline}%`);
  console.log(` Total tokens      : ${stats.totalTokens.toLocaleString()}`);
  console.log("──────────────────────────────────────────\n");

  // ── Write JSON ─────────────────────────────────────────────────────────────

  fs.mkdirSync("results", { recursive: true });
  const dateStr = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  const outPath = path.join(
    "results",
    `${provider}-${dateStr}.json`
  );

  const record: RunRecord = {
    provider,
    runAt: new Date().toISOString(),
    results,
    stats,
  };

  fs.writeFileSync(outPath, JSON.stringify(record, null, 2));
  console.log(` Results written to ${outPath}\n`);
}

main().catch((err) => {
  console.error("\n[chart-scanner] Fatal:", err.message ?? err);
  process.exit(1);
});
