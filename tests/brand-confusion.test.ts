/**
 * Analysis v3 rules: brand confusion (a different product with the same name) and
 * coverage gaps that only count when the answer doesn't address the fact at all.
 */
import { describe, expect, it } from "vitest";
import { classifyAnswer } from "@/lib/classify";
import { diagnose } from "@/lib/diagnose";
import { findingLabel, FINDING_STYLES } from "@/lib/findings";
import { checkAnalysis } from "@/lib/live";
import { resolveMode } from "@/lib/mode";
import { buildSnapshotResults } from "@/lib/results";
import { computeScorecard } from "@/lib/scorecard";
import { buildSummary } from "@/lib/summary";
import type { AuditRun, Brand, Fact } from "@/lib/types";

const fact = (id: string, value: string, confirmed = false): Fact => ({
  id,
  brandId: "b",
  factType: "product_feature",
  value,
  sourceUrl: "https://quill.example/",
  confirmed,
  version: 1,
  confirmedAt: confirmed ? "2026-11-30T00:00:00.000Z" : null,
});
const facts = [fact("f-ai", "Quill AI generates forms from plain language"), fact("f-free", "Free plan: unlimited forms and submissions")];

const ANSWER =
  "\"Quill\" most commonly refers to QuillPrime (accounting software) or Quill (the form builder). QuillPrime handles GST invoicing and inventory for Indian businesses. Quill offers unlimited forms and submissions on its free plan.";

const run = (id: string, promptId: string, answer: string): AuditRun => ({
  id,
  auditId: "a",
  promptId,
  promptVersion: 2,
  promptText: "What are the main features of Quill?",
  runNumber: 1,
  mode: "MOCK",
  modelId: "mock",
  groundingSettings: {},
  generationSettings: {},
  timestamp: "2026-11-30T00:00:00.000Z",
  answer,
  rawCitations: [],
  status: "completed",
  error: null,
});

describe("reading the answer (checkAnalysis)", () => {
  it("keeps namesake passages only when quoted word for word, and covered facts only when they exist", () => {
    const a = checkAnalysis(
      {
        claims: [],
        relevantFactIds: ["f-ai"],
        coveredFactIds: ["f-free", "f-made-up"],
        namesakes: [
          { name: "QuillPrime", excerpt: "QuillPrime handles GST invoicing and inventory for Indian businesses." },
          { name: "QuillPay", excerpt: "QuillPay is a payments app for freelancers." },
        ],
      },
      ANSWER,
      facts,
    );
    expect(a.namesakes).toEqual([{ name: "QuillPrime", excerpt: "QuillPrime handles GST invoicing and inventory for Indian businesses." }]);
    expect(a.coveredFactIds).toEqual(["f-free"]);
  });
});

describe("brand confusion", () => {
  const analysis = {
    claims: [
      // The reading wrongly listed a QuillPrime sentence as a claim: it's dropped, not labelled.
      { excerpt: "QuillPrime handles GST invoicing and inventory for Indian businesses", factId: null, relation: "none" as const },
      { excerpt: "Quill offers unlimited forms and submissions on its free plan", factId: "f-free", relation: "supports" as const },
    ],
    relevantFactIds: ["f-ai", "f-free"],
    coveredFactIds: ["f-free"],
    namesakes: [{ name: "QuillPrime", excerpt: "QuillPrime handles GST invoicing and inventory for Indian businesses." }],
  };
  const r = run("r1", "pf-fact-main-features", ANSWER);
  const out = classifyAnswer({ run: r, prompt: { type: "fact_verification" }, brandName: "Quill", facts, analysis, factsReviewed: true });

  it("is its own potential finding, never 'inaccurate' and never a claim about the company", () => {
    const confusion = out.claims.filter((c) => c.label === "brand_confusion");
    expect(confusion).toHaveLength(1);
    expect(confusion[0]).toMatchObject({ potential: true, matchedFactId: null, answerExcerpt: analysis.namesakes[0].excerpt });
    expect(out.claims.some((c) => c.label === "unverifiable")).toBe(false);
    expect(out.claims.some((c) => c.label === "inaccurate")).toBe(false);
    expect(findingLabel("brand_confusion", true)).toBe("Mixed up with another brand");
    expect(FINDING_STYLES.brand_confusion.meaning).toMatch(/Not an error about the company/);
    expect(out.claims.length).toBeGreaterThan(0);
  });

  it("only the fact the answer doesn't address becomes a coverage gap", () => {
    expect(out.gaps.map((g) => [g.type, g.expectedFactId])).toEqual([["coverage", "f-ai"]]);
  });

  it("doesn't count toward claim accuracy or unsupported claims, and shows in the summary", () => {
    const results = buildSnapshotResults({ runs: [r], claims: out.claims, gaps: out.gaps, facts, brand: null, extraction: [] }, () => ({
      id: "pf-fact-main-features",
      focusArea: "product_features",
      type: "fact_verification",
      questionTemplate: "x",
      version: 2,
    }));
    const score = computeScorecard({ competitors: [], runs: [r], promptFor: () => ({ id: "p", focusArea: "product_features", type: "fact_verification", questionTemplate: "x", version: 2 }), claims: out.claims, gaps: out.gaps });
    expect(score.find((m) => m.id === "unsupported-claims")).toMatchObject({ count: 0, total: 1 });
    expect(score.find((m) => m.id === "verified-accuracy")).toMatchObject({ total: 0 });
    expect(results.counts.brand_confusion).toBe(1);
    expect(results.answers[0].findings.find((f) => f.kind === "brand_confusion")?.title).toBe("Describes a different product with the same name");
    expect(buildSummary(results, { assistant: "Gemini", confirmed: false }).sentences).toContain("In 1 answer, Gemini may have described a different product with your name.");
  });

  it("becomes a deep-audit issue to investigate, with no draft", async () => {
    const brand: Brand = { id: "b", url: "https://quill.example/", name: "Quill", category: "online form builder", competitors: [], ownerId: null, createdAt: "2026-11-30T00:00:00.000Z" };
    const d = await diagnose({ auditId: "a", brand, facts, runs: [r], claims: out.claims, gaps: [], pages: [], mode: resolveMode({}) });
    const issue = d.issues.find((i) => i.kind === "brand_confusion")!;
    expect(issue.observedIssue).toMatch(/^AI answers describe a different product with your name: “QuillPrime handles GST/);
    const action = d.actions.find((a) => a.issueId === issue.id)!;
    expect(action.outcome).toBe("investigate");
    expect(action.recommendedAction).toMatch(/Quill, the online form builder/);
    expect(action.reason).toMatch(/potential finding/);
    expect(d.drafts.some((x) => x.actionId === action.id)).toBe(false);
  });

  it("an answer only about the other product records brand confusion alone, with no coverage gap", () => {
    const only = "QuillPrime handles GST invoicing and inventory for Indian businesses. It runs on Windows.";
    const o = classifyAnswer({
      run: run("r3", "pf-fact-main-features", only),
      prompt: { type: "fact_verification" },
      brandName: "Quill",
      facts,
      analysis: { claims: [], relevantFactIds: ["f-ai", "f-free"], namesakes: [{ name: "QuillPrime", excerpt: "QuillPrime handles GST invoicing and inventory for Indian businesses." }] },
      factsReviewed: true,
    });
    expect(o.claims.map((c) => c.label)).toEqual(["brand_confusion"]);
    expect(o.gaps).toEqual([]);
  });

  it("a mention that only sets the other product aside isn't brand confusion (the reading reports no namesake)", () => {
    const aside = "I'm assuming you mean Quill, the form builder. If you meant QuillPrime accounting software, let me know.";
    const o = classifyAnswer({ run: run("r2", "p", aside), prompt: { type: "fact_verification" }, brandName: "Quill", facts, analysis: { claims: [], relevantFactIds: [], namesakes: [] } });
    expect(o.claims).toHaveLength(0);
  });
});

describe("coverage gaps (analysis v3)", () => {
  const answer = "Pro costs $29 per month. The free plan has unlimited forms.";
  it("a fact a claim is about is never a gap, even when the claim couldn't be checked", () => {
    const o = classifyAnswer({
      run: run("r3", "p", answer),
      prompt: { type: "fact_verification" },
      brandName: "Quill",
      facts,
      analysis: { claims: [{ excerpt: "The free plan has unlimited forms", factId: "f-free", relation: "none" }], relevantFactIds: ["f-free"] },
    });
    expect(o.gaps).toEqual([]);
  });

  it("a fact the reading lists as covered is never a gap", () => {
    const o = classifyAnswer({ run: run("r4", "p", answer), prompt: { type: "fact_verification" }, brandName: "Quill", facts, analysis: { claims: [], relevantFactIds: ["f-free"], coveredFactIds: ["f-free"] } });
    expect(o.gaps).toEqual([]);
  });

  it("discovery questions still never get coverage gaps; old readings without the new fields still work", () => {
    const o = classifyAnswer({ run: run("r5", "p", "Quill is a form builder."), prompt: { type: "discovery" }, brandName: "Quill", facts, analysis: { claims: [], relevantFactIds: ["f-ai"] } });
    expect(o.gaps).toEqual([]);
    const old = classifyAnswer({ run: run("r6", "p", "Forms."), prompt: { type: "fact_verification" }, brandName: "Quill", facts, analysis: { claims: [], relevantFactIds: ["f-ai"] } });
    expect(old.gaps.map((g) => g.expectedFactId)).toEqual(["f-ai"]);
  });
});

describe("duplicate quotes", () => {
  it("the same quote listed twice is one claim, and a contradiction is kept over agreement", () => {
    const answer = "Business is the top tier. Features like workspaces and SSO are reserved for this tier.";
    const a = checkAnalysis(
      {
        claims: [
          { excerpt: "Features like workspaces and SSO are reserved for this tier", factId: "f-free", relation: "supports" },
          { excerpt: "Features like workspaces and SSO are reserved for this tier.", factId: "f-ai", relation: "contradicts" },
        ],
        relevantFactIds: [],
        coveredFactIds: [],
        namesakes: [],
      },
      answer,
      facts,
    );
    expect(a.claims).toHaveLength(1);
    expect(a.claims[0]).toMatchObject({ factId: "f-ai", relation: "contradicts" });
  });
});

describe("several passages about the same other product", () => {
  it("make one finding (the first passage), and none of them counts as a claim about the company", () => {
    const answer = "QuillPrime is an accounting platform. It automates GST invoices. It tracks stock across warehouses. Quill is a form builder.";
    const o = classifyAnswer({
      run: run("r7", "p", answer),
      prompt: { type: "fact_verification" },
      brandName: "Quill",
      facts,
      analysis: {
        claims: [
          { excerpt: "It tracks stock across warehouses", factId: null, relation: "none" },
          { excerpt: "Quill is a form builder", factId: null, relation: "none" },
        ],
        relevantFactIds: [],
        namesakes: [
          { name: "QuillPrime", excerpt: "It tracks stock across warehouses." },
          { name: "QuillPrime", excerpt: "QuillPrime is an accounting platform." },
          { name: "QuillPrime", excerpt: "It automates GST invoices." },
        ],
      },
    });
    expect(o.claims.filter((c) => c.label === "brand_confusion").map((c) => c.answerExcerpt)).toEqual(["QuillPrime is an accounting platform."]);
    expect(o.claims.filter((c) => c.label === "unverifiable").map((c) => c.answerExcerpt)).toEqual(["Quill is a form builder."]);
  });

  it("a passage named after a competitor (not the company's name) is never brand confusion", () => {
    const o = classifyAnswer({
      run: run("r8", "p", "Beacon is a good choice for small teams."),
      prompt: { type: "discovery" },
      brandName: "Quill",
      facts,
      analysis: { claims: [], relevantFactIds: [], namesakes: [{ name: "Beacon", excerpt: "Beacon is a good choice for small teams." }] },
    });
    expect(o.claims).toEqual([]);
  });
});

describe("set-aside lines", () => {
  it("'If you meant TallyPrime, let me know' is never brand confusion, even if the reading lists it", () => {
    for (const line of [
      "If you meant something else, like QuillPrime accounting software, let me know.",
      "I'm assuming you mean Quill, the online form builder, not QuillPrime.",
      "Did you mean QuillPrime, the accounting software?",
    ]) {
      const o = classifyAnswer({
        run: run("r9", "p", line),
        prompt: { type: "fact_verification" },
        brandName: "Quill",
        facts,
        analysis: { claims: [], relevantFactIds: [], namesakes: [{ name: "QuillPrime", excerpt: line }] },
      });
      expect(o.claims, line).toEqual([]);
    }
  });
});
