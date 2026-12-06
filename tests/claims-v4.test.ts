/**
 * Analysis v4 labelling rules: opinions aren't findings, a figure no fact states is
 * never accurate, one claim per sentence (a table row is one sentence), and coverage-gap
 * findings quote nothing from the answer.
 */
import { describe, expect, it } from "vitest";
import { classifyAnswer, splitSentences } from "@/lib/classify";
import { unknownNumbers } from "@/lib/numbers";
import { buildSnapshotResults } from "@/lib/results";
import type { AnswerAnalysis, AuditRun, Fact } from "@/lib/types";

const fact = (id: string, value: string): Fact => ({
  id,
  brandId: "b",
  factType: "pricing",
  value,
  sourceUrl: "https://quill.example/pricing",
  confirmed: false,
  version: 1,
  confirmedAt: null,
});
const facts = [
  fact("free", "Free plan: unlimited forms and unlimited submissions, within fair use"),
  fact("pro", "Pro: $25/month, or $240/year (about $20/month billed yearly)"),
  fact("biz", "Business: $89/month"),
];
const run = (answer: string): AuditRun => ({
  id: "r",
  auditId: "a",
  promptId: "p",
  promptVersion: 2,
  promptText: "How much does Quill cost?",
  runNumber: 1,
  mode: "MOCK",
  modelId: "m",
  groundingSettings: {},
  generationSettings: {},
  timestamp: "2026-11-30T00:00:00.000Z",
  answer,
  rawCitations: [],
  status: "completed",
  error: null,
});
const classify = (answer: string, analysis: AnswerAnalysis, type: "discovery" | "fact_verification" = "fact_verification") =>
  classifyAnswer({ run: run(answer), prompt: { type, focusArea: "pricing_plans" }, brandName: "Quill", facts, analysis, factsReviewed: false });

describe("opinions", () => {
  it("rankings and recommendations aren't findings; one linked to a fact is still checked", () => {
    const answer = "Best free option for creators: Quill. Quill is the budget pick. Quill's free plan has unlimited forms.";
    const out = classify(
      answer,
      {
        claims: [
          { excerpt: "Best free option for creators: Quill", factId: null, relation: "none", opinion: true },
          { excerpt: "Quill is the budget pick", factId: null, relation: "none", opinion: true },
          { excerpt: "Quill's free plan has unlimited forms", factId: "free", relation: "supports", opinion: true },
        ],
        relevantFactIds: [],
      },
      "discovery",
    );
    expect(out.claims.map((c) => [c.label, c.answerExcerpt])).toEqual([["accurate", "Quill's free plan has unlimited forms."]]);
  });
});

describe("figures no fact states", () => {
  it("are never accurate; prices the facts state, $0 and list numbers are fine", () => {
    expect(unknownNumbers("Fair use applies around ~50,000+ submissions per month", facts.map((f) => f.value)).map((n) => n.value)).toEqual([50000]);
    expect(unknownNumbers("Pro is $25/month, or about $20/month billed yearly", facts.map((f) => f.value))).toEqual([]);
    expect(unknownNumbers("1. Free | $0 / month | unlimited forms", facts.map((f) => f.value))).toEqual([]);
    expect(unknownNumbers("It holds a 4.8/5 on G2", facts.map((f) => f.value)).length).toBeGreaterThan(0);

    const out = classify("The free plan is unlimited, up to 50,000 submissions per month.", {
      claims: [{ excerpt: "The free plan is unlimited, up to 50,000 submissions per month", factId: "free", relation: "supports" }],
      relevantFactIds: [],
    });
    expect(out.claims[0].label).toBe("unverifiable");
  });
});

describe("one claim per sentence", () => {
  it("splits on lines and sentence ends, keeping list numbers and one- or two-word pieces with what follows", () => {
    expect(splitSentences("Yes! Quill has a free plan.\n1. Editor. Type on the page.\nPlan | Price\nPro | $25")).toEqual([
      "Yes! Quill has a free plan.",
      "1. Editor. Type on the page.",
      "Plan | Price",
      "Pro | $25",
    ]);
  });

  it("a table row is one claim, quoted whole, labelled by its most important part", () => {
    const answer = "Plan | Monthly | Includes\nPro | $25 / month | Custom domains and priority support";
    const out = classify(answer, {
      claims: [
        { excerpt: "$25 / month", factId: "pro", relation: "supports" },
        { excerpt: "Custom domains and priority support", factId: null, relation: "none" },
      ],
      relevantFactIds: [],
    });
    expect(out.claims.map((c) => [c.label, c.answerExcerpt])).toEqual([["accurate", "Pro | $25 / month | Custom domains and priority support"]]);
  });

  it("order within a sentence: contradiction, then an unbacked figure, then a checked part, then an unchecked remark", () => {
    const answer = "Pro is $30 per month and Business is $89 per month. Free covers 50,000 submissions and unlimited forms. Quill has a free plan, so teams love it.";
    const out = classify(answer, {
      claims: [
        { excerpt: "Pro is $30 per month", factId: "pro", relation: "contradicts" },
        { excerpt: "Business is $89 per month", factId: "biz", relation: "supports" },
        { excerpt: "Free covers 50,000 submissions", factId: null, relation: "none" },
        { excerpt: "unlimited forms", factId: "free", relation: "supports" },
        { excerpt: "Quill has a free plan", factId: "free", relation: "supports" },
        { excerpt: "so teams love it", factId: null, relation: "none" },
      ],
      relevantFactIds: [],
    });
    // "Pro is $30" contradicts one fact and "Business is $89" matches another: partly accurate.
    expect(out.claims.map((c) => c.label)).toEqual(["partly_accurate", "unverifiable", "accurate"]);
    expect(out.claims.map((c) => c.answerExcerpt)).toEqual([
      "Pro is $30 per month and Business is $89 per month.",
      "Free covers 50,000 submissions and unlimited forms.",
      "Quill has a free plan, so teams love it.",
    ]);
  });
});

describe("coverage-gap findings", () => {
  it("say only what was left out, with no quote from the answer", () => {
    const r = run("Pro costs $25 per month.");
    const out = classifyAnswer({ run: r, prompt: { type: "fact_verification", focusArea: "pricing_plans" }, brandName: "Quill", facts, analysis: { claims: [], relevantFactIds: ["free"] }, factsReviewed: false });
    const results = buildSnapshotResults({ runs: [r], claims: out.claims, gaps: out.gaps, facts, brand: null, extraction: [] }, () => ({
      id: "p",
      focusArea: "pricing_plans",
      type: "fact_verification",
      questionTemplate: "x",
      version: 2,
    }));
    const gap = results.answers[0].findings.find((f) => f.kind === "coverage_gap")!;
    expect(gap.title).toBe("Left out: Free plan: unlimited forms and unlimited submissions, within fair use");
    expect(gap.quote).toBe("");
  });
});
