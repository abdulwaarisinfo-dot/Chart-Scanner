import type { AnalysisResult, Bias } from "@/types/analysis";

const VALID_BIASES: Bias[] = ["Long", "Short", "Hold"];

export class ValidationError extends Error {}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function validateAnalysis(raw: any, provider: AnalysisResult["provider"], model: string): AnalysisResult {
  if (!raw || typeof raw !== "object") throw new ValidationError("Not an object");

  if (!VALID_BIASES.includes(raw.bias)) throw new ValidationError(`Invalid bias: ${raw.bias}`);
  if (typeof raw.confidence !== "number") throw new ValidationError("confidence must be a number");
  if (typeof raw.summary !== "string" || !raw.summary.trim()) throw new ValidationError("summary missing");
  if (typeof raw.trend !== "string") throw new ValidationError("trend missing");
  if (typeof raw.momentum !== "string") throw new ValidationError("momentum missing");
  if (typeof raw.risk !== "string") throw new ValidationError("risk missing");
  if (!Array.isArray(raw.reasons) || raw.reasons.length < 1) throw new ValidationError("reasons missing");
  if (typeof raw.invalidation !== "string") throw new ValidationError("invalidation missing");

  const confidence = Math.min(85, Math.max(0, Math.round(raw.confidence)));

  // Low-confidence reads are unhelpful noise — force Hold
  const bias: Bias = confidence < 40 ? "Hold" : (raw.bias as Bias);

  const levels = (arr: unknown[]) =>
    Array.isArray(arr)
      ? arr
          .filter((l): l is { price: unknown; label: unknown } => typeof l === "object" && l !== null)
          .map((l) => ({ price: Number(l.price) || 0, label: String(l.label || "") }))
          .filter((l) => l.price > 0)
      : [];

  return {
    bias,
    confidence,
    summary: String(raw.summary).slice(0, 300),
    trend: String(raw.trend).slice(0, 200),
    momentum: String(raw.momentum).slice(0, 200),
    risk: String(raw.risk).slice(0, 200),
    patterns: Array.isArray(raw.patterns) ? raw.patterns.map(String).slice(0, 6) : [],
    support: levels(raw.support ?? []),
    resistance: levels(raw.resistance ?? []),
    invalidation: String(raw.invalidation).slice(0, 300),
    reasons: (raw.reasons as unknown[]).map(String).slice(0, 5),
    provider,
    model,
  };
}
