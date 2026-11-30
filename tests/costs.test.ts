import { describe, expect, it } from "vitest";
import { formatUsd, summarizeCosts } from "@/lib/costs";
import { geminiCost, rateFor, tavilyCost } from "@/lib/pricing-rates";
import type { UsageRecord } from "@/lib/types";

const rec = (r: Partial<UsageRecord>): UsageRecord => ({
  step: "asking",
  at: "2026-11-29T00:00:00.000Z",
  provider: "gemini",
  purpose: "answer",
  model: "gemini-3.5-flash",
  inputTokens: 0,
  outputTokens: 0,
  searchQueries: 0,
  credits: 0,
  estCostUsd: 0,
  ...r,
});

describe("cost estimates", () => {
  it("uses the rates file: tokens, grounding searches and Tavily credits", () => {
    // 1M input at $1.50 + 1M output at $9.00 + 2 searches at $14/1000.
    expect(geminiCost("gemini-3.5-flash", 1_000_000, 1_000_000, 2)).toBeCloseTo(10.528, 6);
    expect(geminiCost("gemini-3.5-flash-002", 1_000_000, 0, 0)).toBeCloseTo(1.5, 6); // version suffix
    expect(tavilyCost(3)).toBeCloseTo(0.024, 6);
  });

  it("never guesses a price for a model without a known rate", () => {
    expect(geminiCost("gemini-4-hydrogen", 1000, 1000, 1)).toBeNull();
    expect(geminiCost("some-new-model", 1000, 1000, 0)).toBeNull();
    // gemini-3.5-flash-lite isn't priced as gemini-3.5-flash.
    expect(rateFor("gemini-3.5-flash-lite")?.inputPerMillion).toBeNull();
  });

  it("sums an audit's calls by purpose, keeping unknown rates out of the total", () => {
    const s = summarizeCosts([
      rec({ estCostUsd: 0.01, inputTokens: 100, outputTokens: 50, searchQueries: 2 }),
      rec({ estCostUsd: 0.02, inputTokens: 200, outputTokens: 60 }),
      rec({ purpose: "analysis", model: "gemini-4-hydrogen", estCostUsd: null }),
      rec({ provider: "tavily", purpose: "page_read", model: null, credits: 2, estCostUsd: 0.016, creditsEstimated: true }),
    ]);
    expect(s.totalUsd).toBeCloseTo(0.046, 6);
    expect(s.geminiCalls).toBe(3);
    expect(s.tavilyCredits).toBe(2);
    expect(s.unknownRateCalls).toBe(1);
    expect(s.creditsEstimated).toBe(true);
    expect(s.lines.find((l) => l.purpose === "answer")).toMatchObject({ calls: 2, inputTokens: 300, outputTokens: 110, searchQueries: 2 });
    expect(formatUsd(s.totalUsd)).toBe("$0.0460");
    expect(formatUsd(0)).toBe("$0");
  });
});
