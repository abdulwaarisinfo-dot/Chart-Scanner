import { GoogleGenerativeAI } from "@google/generative-ai";
import { validateAnalysis } from "./validator";
import { SYSTEM_PROMPT, USER_PROMPT } from "./prompt";
import type { AnalysisResult } from "@/types/analysis";

const MODEL = process.env.GEMINI_MODEL ?? "gemini-1.5-flash";

export async function analyzeWithGemini(imageBase64: string, mimeType: string): Promise<AnalysisResult> {
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);
  const model = genAI.getGenerativeModel({
    model: MODEL,
    systemInstruction: SYSTEM_PROMPT,
    generationConfig: { responseMimeType: "application/json" },
  });

  const result = await model.generateContent([
    { inlineData: { data: imageBase64, mimeType } },
    USER_PROMPT,
  ]);

  const text = result.response.text();
  const json = extractJson(text);
  return validateAnalysis(json, "gemini", MODEL);
}

function extractJson(text: string): unknown {
  // Gemini with responseMimeType=json usually returns clean JSON,
  // but strip fences defensively
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("No JSON found in Gemini response");
  return JSON.parse(match[0]);
}
