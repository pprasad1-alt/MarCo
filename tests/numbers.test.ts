import { describe, expect, it } from "vitest";
import { classifyAnswer } from "@/lib/classify";
import { compareNumbers, extractNumbers } from "@/lib/numbers";
import type { Fact } from "@/lib/types";

describe("number double check", () => {
  it("reads prices with currency, period and per-user wording", () => {
    expect(extractNumbers("Starter costs $49 per user per month")).toEqual([{ kind: "money", value: 49, currency: "$", period: "month", perUser: true }]);
    expect(extractNumbers("€3,480 a year")).toEqual([{ kind: "money", value: 3480, currency: "€", period: "year", perUser: false }]);
    expect(extractNumbers("49 USD/mo")[0]).toMatchObject({ kind: "money", value: 49, currency: "$", period: "month" });
    expect(extractNumbers("$1.5k per year")[0]).toMatchObject({ value: 1500, period: "year" });
    expect(extractNumbers("Founded in 2019, save 25%, free for up to 5 users")).toEqual([
      { kind: "percent", value: 25 },
      { kind: "year", value: 2019 },
      { kind: "count", value: 5, unit: "user" },
    ]);
  });

  it.each([
    ["$49", "Starter plan costs $49 per month", "match"],
    ["It costs $49/month.", "$49 per user per month, billed monthly", "match"],
    ["The Starter plan is $3,480 per year.", "Starter costs $290 per month", "match"],
    ["about $290 a month", "$3,480 billed annually", "match"],
    ["$29 per month billed annually", "$39 per month, or $29 per month billed annually", "match"],
    ["49 USD", "$49", "match"],
    ["Founded in 2019", "Founded in 2019 in Austin, Texas", "match"],
    ["free for up to 5 users", "Free plan for up to 5 users", "match"],
    ["Plans start at $99 per month.", "Starter costs $49 per month", "differ"],
    ["€250 per month", "€290 per month", "differ"],
    ["$49 per year", "$49 per month", "differ"],
    ["€49 per month", "$49 per month", "differ"],
    ["Founded in 2015", "Founded in 2019", "differ"],
    ["free for up to 10 users", "Free plan for up to 5 users", "differ"],
    ["Saves 30% on annual plans", "Save 25% with annual billing", "differ"],
    ["It offers a free plan.", "There is no free plan; there is a 14-day free trial", "not_numeric"],
    ["It integrates with SAP.", "Integrates with Xero", "not_numeric"],
  ])("%s vs %s -> %s", (claim, fact, expected) => {
    expect(compareNumbers(claim, fact)).toBe(expected);
  });

  const fact: Fact = {
    id: "f1",
    brandId: "b",
    factType: "pricing",
    value: "Starter costs $49 per user per month",
    sourceUrl: "https://acme.example/pricing",
    confirmed: true,
    version: 1,
    confirmedAt: "2026-11-30T00:00:00.000Z",
  };
  const classify = (excerpt: string) =>
    classifyAnswer({
      run: { id: "r1", answer: `${excerpt} More text.` },
      prompt: { type: "fact_verification" },
      brandName: "Acme",
      facts: [fact],
      analysis: { claims: [{ excerpt, factId: "f1", relation: "contradicts" }], relevantFactIds: [] },
      factsReviewed: true,
    }).claims[0];

  it('"$49 vs $49/month" is not called inaccurate: unverifiable, needs verification', () => {
    expect(classify("Acme costs $49.")).toMatchObject({ label: "unverifiable", needsVerification: true, matchedFactId: "f1" });
  });

  it("a real price difference stays inaccurate", () => {
    const c = classify("Acme costs $99 per user per month.");
    expect(c).toMatchObject({ label: "inaccurate", matchedFactId: "f1" });
    expect(c.needsVerification).toBeUndefined();
  });

  it("a non-numeric contradiction keeps the reading's verdict", () => {
    expect(classify("Acme is free for everyone.").label).toBe("inaccurate");
  });
});

describe("evidence strength rules", () => {
  it("high needs repeat runs and a confirmed fact (or a visibility gap); needs-verification is always low", async () => {
    const { evidenceStrength } = await import("@/lib/priority");
    const base = { occurrences: 1, needsFact: true, confirmedFact: false, cited: false };
    expect(evidenceStrength({ ...base, occurrences: 3, confirmedFact: true })).toBe("high");
    expect(evidenceStrength({ ...base, occurrences: 2, needsFact: false })).toBe("high"); // visibility gap
    expect(evidenceStrength({ ...base, occurrences: 3 })).toBe("medium"); // unconfirmed fact
    expect(evidenceStrength({ ...base, confirmedFact: true, cited: true })).toBe("medium");
    expect(evidenceStrength({ ...base, confirmedFact: true })).toBe("low"); // once, no sources
    expect(evidenceStrength({ ...base, occurrences: 3, confirmedFact: true, needsVerification: true })).toBe("low");
  });
});
