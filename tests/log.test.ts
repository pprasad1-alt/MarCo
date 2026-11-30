import { afterEach, describe, expect, it, vi } from "vitest";
import { errorKind, log, safeMessage } from "@/lib/log";
import { GeminiError } from "@/lib/gemini";

afterEach(() => vi.restoreAllMocks());

describe("structured logs", () => {
  it("writes one JSON line with safe fields only", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    log.error({ event: "step_failed", auditId: "a1", step: "asking", kind: "gemini_quota", message: "HTTP 429 for key=AIzaSyA1234567890abcdef" });
    const line = JSON.parse(spy.mock.calls[0][0] as string);
    expect(line).toMatchObject({ level: "error", event: "step_failed", auditId: "a1", step: "asking", kind: "gemini_quota" });
    expect(line.message).not.toMatch(/AIza/);
    expect(line.message).toContain("[redacted]");
  });

  it("masks keys and shortens long messages", () => {
    expect(safeMessage("Bearer tvly-abc123XYZ and sb_secret_zzz9 and eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZSJ9.sig")).toBe(
      "Bearer [redacted] and [redacted] and [redacted]",
    );
    expect(safeMessage("x".repeat(500))!.length).toBe(200);
  });

  it("names error kinds without their details", () => {
    expect(errorKind(new GeminiError("daily_quota", "long body with page text"))).toBe("gemini_daily_quota");
    expect(errorKind(new TypeError("boom"))).toBe("typeerror");
  });
});
