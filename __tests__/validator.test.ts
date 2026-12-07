import { validateAnalysis, ValidationError } from "../src/lib/validator";

const good = {
  bias: "Long",
  confidence: 70,
  summary: "Bullish breakout. Watch for retest.",
  trend: "Uptrend",
  momentum: "RSI pushing 60",
  risk: "Volume declining",
  patterns: ["Ascending triangle"],
  support: [{ price: 100, label: "Recent low" }],
  resistance: [{ price: 110, label: "Prior high" }],
  invalidation: "Close below 98",
  reasons: ["Higher highs", "Volume confirm"],
};

test("validates a correct payload", () => {
  const r = validateAnalysis(good, "claude", "claude-sonnet-5-5");
  expect(r.bias).toBe("Long");
  expect(r.confidence).toBe(70);
  expect(r.provider).toBe("claude");
  expect(r.model).toBe("claude-sonnet-5-5");
});

test("caps confidence at 85", () => {
  const r = validateAnalysis({ ...good, confidence: 99 }, "claude", "m");
  expect(r.confidence).toBe(85);
});

test("forces Hold when confidence < 40", () => {
  const r = validateAnalysis({ ...good, bias: "Short", confidence: 30 }, "claude", "m");
  expect(r.bias).toBe("Hold");
});

test("throws on missing bias", () => {
  expect(() => validateAnalysis({ ...good, bias: "Maybe" }, "claude", "m")).toThrow(ValidationError);
});

test("throws on non-object", () => {
  expect(() => validateAnalysis(null, "claude", "m")).toThrow(ValidationError);
});

test("strips levels with price=0", () => {
  const r = validateAnalysis({ ...good, support: [{ price: 0, label: "bad" }, { price: 100, label: "ok" }] }, "claude", "m");
  expect(r.support).toHaveLength(1);
});

test("accepts gemini provider", () => {
  const r = validateAnalysis(good, "gemini", "gemini-1.5-flash");
  expect(r.provider).toBe("gemini");
  expect(r.model).toBe("gemini-1.5-flash");
});
