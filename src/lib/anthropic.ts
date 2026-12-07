import Anthropic from "@anthropic-ai/sdk";
import { validateAnalysis } from "./validator";
import { SYSTEM_PROMPT, USER_PROMPT } from "./prompt";
import type { AnalysisResult } from "@/types/analysis";

const MODEL = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5";

export async function analyzeWithClaude(imageBase64: string, mimeType: string): Promise<AnalysisResult> {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  const msg = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mimeType as "image/jpeg", data: imageBase64 } },
          { type: "text", text: USER_PROMPT },
        ],
      },
    ],
  });

  const text = msg.content.find((b) => b.type === "text")?.text ?? "";
  const json = extractJson(text);
  return validateAnalysis(json, "claude", MODEL);
}

function extractJson(text: string): unknown {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("No JSON found in response");
  return JSON.parse(match[0]);
}
