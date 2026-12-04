/** Discovery questions use plain buyer words, never the site's own terms (Kira run on kiraops.io). */
import { describe, expect, it } from "vitest";
import { buildQuestions, isSiteJargon, plainSlot, SNAPSHOT_PROMPT_IDS_V2, DEEP_PROMPT_IDS_V2 } from "@/lib/prompts";

const kira = {
  name: "Kira",
  category: "manufacturing operations software",
  buyer: "plant managers, operations leaders, and frontline manufacturing teams",
  useCases: ["managing daily huddles and SQDIP boards", "reducing abnormality latency on the factory floor", "guiding root-cause analysis with AI"],
  competitors: ["fabriq", "QAD redzone", "tervene"],
};

describe("plain discovery wording", () => {
  it("spots site jargon", () => {
    expect(isSiteJargon("SQDIP boards")).toBe(true);
    expect(isSiteJargon("reducing abnormality latency on the factory floor")).toBe(true);
    expect(isSiteJargon("storing fixes in the Intelligence Vault")).toBe(true);
    expect(isSiteJargon("guiding root-cause analysis with AI")).toBe(false);
    expect(isSiteJargon("syncing contacts with your CRM")).toBe(false);
    expect(isSiteJargon("measuring Scope 3 emissions")).toBe(false);
  });

  it("keeps the plain part of a use case", () => {
    expect(plainSlot("managing daily huddles and SQDIP boards")).toBe("managing daily huddles");
    expect(plainSlot("reducing abnormality latency on the factory floor")).toBeUndefined();
  });

  it("Kira's discovery questions don't use words only its own pages would match", () => {
    const qs = [...buildQuestions(SNAPSHOT_PROMPT_IDS_V2, kira), ...buildQuestions(DEEP_PROMPT_IDS_V2.product_features, kira), ...buildQuestions(DEEP_PROMPT_IDS_V2.use_cases_customers, kira)];
    const discovery = qs.filter((q) => q.type === "discovery").map((q) => q.text);
    expect(discovery.length).toBeGreaterThan(4);
    for (const q of discovery) {
      expect(q).not.toMatch(/SQDIP|abnormality latency|Kira/);
    }
    expect(discovery).toContain("What should I use for managing daily huddles?");
    expect(discovery).toContain("What is the best tool for guiding root-cause analysis with AI?");
  });
});
