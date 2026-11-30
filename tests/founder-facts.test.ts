import { describe, expect, it } from "vitest";
import { classifyAnswer } from "@/lib/classify";
import { canApproveDraft } from "@/lib/types";
import { checkDraftClaims } from "@/lib/drafts";
import { founderFact } from "@/lib/founder-facts";
import { publicFacts } from "@/lib/share";
import type { Fact } from "@/lib/types";

const at = "2026-11-30T00:00:00.000Z";
const site: Fact = {
  id: "b-f1",
  brandId: "b",
  factType: "pricing",
  value: "Team plan costs $8 per user per month",
  sourceUrl: "https://acme.example/pricing",
  confirmed: true,
  version: 1,
  confirmedAt: at,
};

describe("founder-added facts", () => {
  it("are confirmed by the founder, typed from the focus area, with or without a source", () => {
    const made = founderFact("b", [site], { value: "Integrates with Microsoft Teams.", focusArea: "integrations" }, at);
    if (!made.ok) throw new Error(made.error);
    expect(made.fact).toMatchObject({ factType: "integration", value: "Integrates with Microsoft Teams", sourceUrl: null, confirmed: true, addedByFounder: true });
    const sourced = founderFact("b", [site], { value: "SOC 2 Type II certified", focusArea: "company_credibility", sourceUrl: "acme.example/security" }, at);
    expect(sourced.ok && sourced.fact.sourceUrl).toBe("https://acme.example/security");
  });

  it("reject private or invalid source links, and duplicates", () => {
    expect(founderFact("b", [], { value: "Something true", focusArea: "integrations", sourceUrl: "http://127.0.0.1/x" }, at).ok).toBe(false);
    expect(founderFact("b", [site], { value: "team plan costs $8 per user per month", focusArea: "pricing_plans" }, at)).toMatchObject({
      ok: false,
      error: "That fact is already on the list.",
    });
  });

  it("are used to check AI answers (a contradiction is inaccurate)", () => {
    const mine = founderFact("b", [], { value: "Integrates with Microsoft Teams", focusArea: "integrations" }, at);
    if (!mine.ok) throw new Error();
    const { claims } = classifyAnswer({
      run: { id: "r", answer: "Acme has no Microsoft Teams integration." },
      prompt: { type: "fact_verification" },
      brandName: "Acme",
      facts: [mine.fact],
      analysis: { claims: [{ excerpt: "Acme has no Microsoft Teams integration", factId: mine.fact.id, relation: "contradicts" }], relevantFactIds: [] },
      factsReviewed: true,
    });
    expect(claims[0]).toMatchObject({ label: "inaccurate", potential: false });
  });

  it("a draft sentence based on one without a source needs the founder's explicit confirmation", () => {
    const mine = founderFact("b", [], { value: "Integrates with Microsoft Teams", focusArea: "integrations" }, at);
    if (!mine.ok) throw new Error();
    const text = "Acme integrates with Microsoft Teams.";
    const [before] = checkDraftClaims(text, [mine.fact]);
    expect(before).toMatchObject({ supported: false, needsAcknowledgement: true, factId: mine.fact.id });
    expect(canApproveDraft({ claimChecks: [before] })).toBe(false);
    const [after] = checkDraftClaims(text, [mine.fact], [{ claimText: text, factId: mine.fact.id, confirmedByYou: true }]);
    expect(after).toMatchObject({ supported: true, confirmedByYou: true, sourceUrl: null });
    // Or a source link instead.
    const [linked] = checkDraftClaims(text, [mine.fact], [{ claimText: text, sourceUrl: "https://acme.example/integrations" }]);
    expect(linked).toMatchObject({ supported: true, sourceUrl: "https://acme.example/integrations" });
  });

  it("are never shown on share links", () => {
    const mine = founderFact("b", [site], { value: "Integrates with Microsoft Teams", focusArea: "integrations" }, at);
    if (!mine.ok) throw new Error();
    const edited: Fact = { ...site, id: "b-f2", value: "Team plan costs $9", version: 2 };
    expect(publicFacts([site, mine.fact, edited]).map((f) => f.id)).toEqual(["b-f1"]);
    expect(publicFacts([site])[0].confirmed).toBe(false);
  });
});
