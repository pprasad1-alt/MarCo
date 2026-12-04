/** The test safety net blocks the real Gemini API (CLAUDE.md: never use the Gemini quota). */
import { describe, expect, it } from "vitest";

describe("no real Gemini calls in tests", () => {
  it("has no key and blocks requests to Google's AI service", async () => {
    expect(process.env.GEMINI_API_KEY ?? "").toBe("");
    await expect(fetch("https://generativelanguage.googleapis.com/v1beta/models")).rejects.toThrow(/Blocked/);
  });
});
