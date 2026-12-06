/**
 * "Partly accurate": one sentence where part matches a fact and part contradicts one. Used ONLY when
 * both a supporting and a contradicting fact exist in that sentence. Trust rules unchanged: nothing is
 * accurate without a matching fact, nothing is wrong without a contradicting fact.
 */
import { describe, expect, it } from "vitest";
import { classifyAnswer } from "@/lib/classify";
import { loadSample } from "@/lib/sample-registry";
import tallyAnalysis from "@/fixtures/samples/tally.analysis.json";
import type { AnswerAnalysis, Fact } from "@/lib/types";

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
const facts = [fact("pro", "Pro: $25/month"), fact("biz", "Business: $89/month, or $890/year (about $74/month billed yearly)")];
const label = (answer: string, claims: AnswerAnalysis["claims"]) =>
  classifyAnswer({
    run: { id: "r", answer },
    prompt: { type: "fact_verification", focusArea: "pricing_plans" },
    brandName: "Quill",
    facts,
    analysis: { claims, relevantFactIds: [] },
  }).claims.map((c) => c.label);

describe("Partly accurate", () => {
  it("needs a supporting AND a contradicting fact in the same sentence", () => {
    const s = "Pro is $25 per month, while another page says $35 per month.";
    expect(
      label(s, [
        { excerpt: "Pro is $25 per month,", factId: "pro", relation: "supports" },
        { excerpt: "while another page says $35 per month.", factId: "pro", relation: "contradicts" },
      ]),
    ).toEqual(["partly_accurate"]);
  });

  it("a contradiction alone stays inaccurate", () => {
    expect(label("Pro is $35 per month.", [{ excerpt: "Pro is $35 per month.", factId: "pro", relation: "contradicts" }])).toEqual(["inaccurate"]);
  });

  it("a contradiction next to an unchecked remark stays inaccurate (no supporting fact)", () => {
    expect(
      label("Pro is $35 per month, and teams love it.", [
        { excerpt: "Pro is $35 per month,", factId: "pro", relation: "contradicts" },
        { excerpt: "and teams love it.", factId: null, relation: "none" },
      ]),
    ).toEqual(["inaccurate"]);
  });

  it("a 'contradiction' whose numbers match the fact is no contradiction, so never partly accurate", () => {
    const out = label("Pro is $25 per month, and Business is $89 per month.", [
      { excerpt: "Pro is $25 per month,", factId: "pro", relation: "supports" },
      { excerpt: "and Business is $89 per month.", factId: "biz", relation: "contradicts" },
    ]);
    expect(out).not.toContain("partly_accurate");
    expect(out).not.toContain("inaccurate");
  });

  it("matching parts in separate sentences are never merged into partly accurate", () => {
    expect(
      label("Pro is $25 per month. Business is $99 per month.", [
        { excerpt: "Pro is $25 per month.", factId: "pro", relation: "supports" },
        { excerpt: "Business is $99 per month.", factId: "biz", relation: "contradicts" },
      ]),
    ).toEqual(["accurate", "inaccurate"]);
  });

  it("Tally sample: Claude's “$89 … another page says $149” sentence is partly accurate, and every partly accurate claim has both facts", () => {
    const found = loadSample("tally");
    if (!found || !found.ok) throw new Error("Tally sample missing");
    const partly = found.report.assistants.flatMap((a) =>
      a.results.answers.flatMap((v) => v.findings.filter((f) => f.kind === "partly_accurate").map((f) => ({ a: a.assistant, q: v.prompt.id, f }))),
    );
    expect(partly.map((p) => p.f.quote)).toContainEqual(expect.stringContaining("another Tally comparison page says $149 per month"));
    const saved = tallyAnalysis.assistants as Record<string, Record<string, { analysis: AnswerAnalysis }>>;
    for (const { a, q, f } of partly) {
      const parts = saved[a][q].analysis.claims.filter((c) => f.quote.includes(c.excerpt.replace(/^[-\s]+/, "").trim()));
      expect(parts.some((c) => c.relation === "supports" && c.factId)).toBe(true);
      expect(parts.some((c) => c.relation === "contradicts" && c.factId)).toBe(true);
    }
  });
});
