import type { AnalysisResult } from "@/types/analysis";

export type Provider = "claude" | "gemini" | "openai";

export function activeProvider(): Provider {
  const p = (process.env.AI_PROVIDER ?? "claude").toLowerCase();
  if (p === "gemini") return "gemini";
  if (p === "openai") return "openai";
  return "claude";
}

export async function analyzeChart(imageBase64: string, mimeType: string): Promise<AnalysisResult> {
  const provider = activeProvider();

  if (provider === "gemini") {
    const { analyzeWithGemini } = await import("./gemini");
    return analyzeWithGemini(imageBase64, mimeType);
  }

  if (provider === "openai") {
    const { analyzeWithOpenAI } = await import("./openai");
    return analyzeWithOpenAI(imageBase64, mimeType);
  }

  const { analyzeWithClaude } = await import("./anthropic");
  return analyzeWithClaude(imageBase64, mimeType);
}
