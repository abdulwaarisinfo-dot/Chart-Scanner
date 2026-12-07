export const SYSTEM_PROMPT = `You are a technical-analysis assistant. Your only job is to read price charts and return structured JSON. Never give financial advice. Never claim certainty.`;

export const USER_PROMPT = `Analyze the price chart in the image. Reply with ONLY valid JSON — no markdown, no code fences, no commentary.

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
