import { activeProvider } from "../src/lib/ai";

test("defaults to claude", () => {
  delete process.env.AI_PROVIDER;
  expect(activeProvider()).toBe("claude");
});

test("returns gemini when set", () => {
  process.env.AI_PROVIDER = "gemini";
  expect(activeProvider()).toBe("gemini");
  delete process.env.AI_PROVIDER;
});

test("returns openai when set", () => {
  process.env.AI_PROVIDER = "openai";
  expect(activeProvider()).toBe("openai");
  delete process.env.AI_PROVIDER;
});

test("returns claude for unknown value", () => {
  process.env.AI_PROVIDER = "groq";
  expect(activeProvider()).toBe("claude");
  delete process.env.AI_PROVIDER;
});

test("is case-insensitive", () => {
  process.env.AI_PROVIDER = "GEMINI";
  expect(activeProvider()).toBe("gemini");
  delete process.env.AI_PROVIDER;
});

test("openai is case-insensitive", () => {
  process.env.AI_PROVIDER = "OpenAI";
  expect(activeProvider()).toBe("openai");
  delete process.env.AI_PROVIDER;
});
