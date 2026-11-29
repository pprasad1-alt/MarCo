import { describe, expect, it } from "vitest";
import { applyQuestionEdits, deepQuestionsFor, questionContext } from "@/lib/audit";
import {
  buildQuestions,
  DEEP_PROMPT_IDS_V2,
  getPrompt,
  mentionsBrand,
  PROMPT_LIBRARY,
  PROMPT_LIBRARY_V2,
  SNAPSHOT_PROMPT_IDS_V2,
} from "@/lib/prompts";
import { FOCUS_AREAS, type Brand, type Fact } from "@/lib/types";

const brand = (b: Partial<Brand>): Brand => ({
  id: "b",
  url: "https://example.com/",
  name: "X",
  category: "software",
  competitors: [],
  ownerId: null,
  createdAt: "2026-11-29T00:00:00.000Z",
  ...b,
});
const fact = (id: string, factType: Fact["factType"], value: string, topic: string | null, confirmed = true): Fact => ({
  id,
  brandId: "b",
  factType,
  value,
  sourceUrl: "https://example.com/p",
  confirmed,
  version: 1,
  confirmedAt: confirmed ? "2026-11-29T00:00:00.000Z" : null,
  topic,
});

// A carbon accounting company (not a project management tool).
const carbon = brand({
  name: "Tallyleaf",
  category: "carbon accounting software",
  buyer: "mid-sized European companies",
  useCases: ["measuring Scope 3 emissions", "preparing CSRD reports"],
  competitors: ["Carbonfolio", "Emitrack"],
});
const carbonFacts = [
  fact("c1", "integration", "Integrates with SAP", "SAP"),
  fact("c2", "integration", "Integrates with Xero", "Xero"),
  fact("c3", "product_feature", "Supplier emissions surveys", "supplier surveys"),
  fact("c4", "pricing", "Starter plan costs €290 per month", "Starter plan"),
  fact("c5", "product_feature", "Unconfirmed: carbon offsets marketplace", "offsets marketplace", false),
];
// A project management tool, whose own facts mention PM terms.
const pm = brand({
  name: "FlowOps",
  category: "project management software",
  buyer: "fast-growing startups",
  useCases: ["running sprints and roadmaps for software teams"],
  competitors: ["Asana", "ClickUp"],
});
const pmFacts = [fact("p1", "integration", "Integrates with GitHub", "GitHub"), fact("p2", "product_feature", "Built-in time tracking", "time tracking")];

const PM_TERMS = /sprint|roadmap|time tracking|github|figma|slack/i;

function allQuestions(b: Brand, facts: Fact[]) {
  return [
    ...buildQuestions(SNAPSHOT_PROMPT_IDS_V2, questionContext(b)),
    ...FOCUS_AREAS.flatMap((area) => deepQuestionsFor(b, facts, area)),
  ];
}

describe("question library version 2", () => {
  it("keeps version 1 untouched for older audits", () => {
    expect(PROMPT_LIBRARY.every((p) => p.version === 1)).toBe(true);
    expect(PROMPT_LIBRARY_V2.every((p) => p.version === 2 && p.id.startsWith("v2-"))).toBe(true);
    expect(getPrompt("pp-fact-cost").version).toBe(1);
  });

  it("snapshot: 3 discovery questions then 2 about the company; deep audits: 5 per focus area", () => {
    expect(SNAPSHOT_PROMPT_IDS_V2.map((id) => getPrompt(id).type)).toEqual([
      "discovery",
      "discovery",
      "discovery",
      "fact_verification",
      "fact_verification",
    ]);
    for (const area of FOCUS_AREAS) {
      expect(DEEP_PROMPT_IDS_V2[area]).toHaveLength(5);
      expect(DEEP_PROMPT_IDS_V2[area].every((id) => getPrompt(id).focusArea === area)).toBe(true);
    }
  });

  it("carbon accounting company: questions fit it, never name it in discovery, and contain no project-management terms", () => {
    const qs = allQuestions(carbon, carbonFacts);
    for (const q of qs) {
      if (q.type === "discovery") expect(mentionsBrand(q.text, "Tallyleaf"), q.text).toBe(false);
      expect(q.text, q.text).not.toMatch(PM_TERMS);
      expect(q.text).not.toMatch(/\{|\}/);
    }
    const texts = qs.map((q) => q.text);
    expect(texts).toContain("What are the best carbon accounting software tools for mid-sized European companies?");
    expect(texts).toContain("What should I use for measuring Scope 3 emissions?");
    expect(texts).toContain("What are the best alternatives to Carbonfolio?");
    // Deep audit fact questions come from CONFIRMED facts in the focus area.
    expect(texts).toContain("Does Tallyleaf integrate with SAP?");
    expect(texts).toContain("Does Tallyleaf integrate with Xero?");
    expect(texts).toContain("Does Tallyleaf offer supplier surveys?");
    expect(texts).toContain("What does the Starter plan of Tallyleaf include, and how much does it cost?");
    expect(texts.some((t) => /offsets marketplace/.test(t))).toBe(false); // unconfirmed fact
  });

  it("project management tool: PM terms appear only when they come from its own profile or facts", () => {
    const qs = allQuestions(pm, pmFacts);
    for (const q of qs) {
      if (q.type === "discovery") expect(mentionsBrand(q.text, "FlowOps"), q.text).toBe(false);
      if (PM_TERMS.test(q.text)) {
        const fromCompany = [...(pm.useCases ?? []), ...pmFacts.map((f) => f.topic!)].some((s) => q.text.includes(s));
        expect(fromCompany, q.text).toBe(true);
      }
    }
    expect(qs.map((q) => q.text)).toContain("Does FlowOps integrate with GitHub?");
  });

  it("uses fallback wording when a slot can't be filled, and never invents a competitor", () => {
    const bare = brand({ name: "Tallyleaf", category: "carbon accounting software" });
    const qs = allQuestions(bare, []);
    for (const q of qs) {
      expect(q.text).not.toMatch(/\{|\}|undefined|market leader|Carbonfolio|Emitrack/);
      if (q.type === "discovery") expect(mentionsBrand(q.text, "Tallyleaf")).toBe(false);
    }
    const snapshot = buildQuestions(SNAPSHOT_PROMPT_IDS_V2, questionContext(bare));
    expect(snapshot[2]).toMatchObject({ usedFallback: true, text: "What are the leading carbon accounting software tools, and how do they compare?" });
    // No two questions in one audit are the same.
    for (const area of FOCUS_AREAS) {
      const texts = deepQuestionsFor(bare, [], area).map((q) => q.text.toLowerCase());
      expect(new Set(texts).size).toBe(5);
    }
  });

  it("a competitor whose name contains the brand is not used in a discovery question", () => {
    const b = brand({ name: "Flow", category: "workflow software", competitors: ["Flow Pro"] });
    const q = buildQuestions(["v2-cmp-d-alternatives"], questionContext(b))[0];
    expect(q.usedFallback).toBe(true);
    expect(mentionsBrand(q.text, "Flow")).toBe(false);
  });

  it("edited questions: wording can change, but a discovery question may never name the brand", () => {
    const planned = deepQuestionsFor(carbon, carbonFacts, "integrations");
    const edits = planned.map((q) => ({ promptId: q.promptId, text: q.text }));
    edits[0].text = "Which carbon accounting tools connect best with ERP systems?";
    const ok = applyQuestionEdits(planned, edits, "Tallyleaf");
    expect(ok.ok && ok.questions[0].text).toBe("Which carbon accounting tools connect best with ERP systems?");
    edits[1].text = "Is Tallyleaf the best choice for integrations?";
    const bad = applyQuestionEdits(planned, edits, "Tallyleaf");
    expect(bad).toMatchObject({ ok: false });
    expect(!bad.ok && bad.error).toMatch(/must not name Tallyleaf/);
    const reordered = applyQuestionEdits(planned, [...edits].reverse(), "Tallyleaf");
    expect(reordered.ok).toBe(false);
  });
});
