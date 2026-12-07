import { SYSTEM_PROMPT, USER_PROMPT } from "../src/lib/prompt";

test("system prompt exists and doesn't claim to give financial advice", () => {
  expect(typeof SYSTEM_PROMPT).toBe("string");
  expect(SYSTEM_PROMPT.toLowerCase()).toContain("never give financial advice");
});

test("user prompt requests JSON output", () => {
  expect(USER_PROMPT).toContain('"bias"');
  expect(USER_PROMPT).toContain('"confidence"');
  expect(USER_PROMPT).toContain('"reasons"');
});

test("user prompt includes non-chart rejection rule", () => {
  expect(USER_PROMPT).toContain("not a price chart");
});
