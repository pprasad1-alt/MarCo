import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatScore, LabeledSet, runEval } from "@/lib/eval";
import type { AnswerAnalysis } from "@/lib/types";

const set = LabeledSet.parse(JSON.parse(readFileSync("evals/labeled.json", "utf8")));

/** Links the simple word-overlap helper below can't work out on its own. */
const LINKS: Record<string, string> = { "Tallyleaf doesn't publish its prices; you need to request a quote": "t2" };

/** A reading that finds exactly the labelled claims, tied to the facts a careful person would use. */
function perfectReading(): Record<string, AnswerAnalysis> {
  const map: Record<string, AnswerAnalysis> = {};
  for (const ex of set.examples) {
    const facts = set.brands[ex.brand].facts;
    const factFor = (quote: string) => {
      const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}$€]+/gu) ?? []);
      const q = words(quote);
      let best: { id: string; n: number } | null = null;
      for (const f of facts) {
        const n = [...words(f.value)].filter((w) => q.has(w) && w.length > 2).length;
        if (!best || n > best.n) best = { id: f.id, n };
      }
      return best && best.n > 0 ? `${ex.brand}-${best.id}` : null;
    };
    map[ex.id] = {
      claims: ex.expected.claims.flatMap((c) => {
        const factId = c.label === "unverifiable" ? null : (LINKS[c.quote] ? `${ex.brand}-${LINKS[c.quote]}` : factFor(c.quote));
        if (c.label === "partly_accurate") {
          // One sentence, two parts: the first matches the fact, the second contradicts it.
          const cut = c.quote.indexOf(", ") + 1;
          return [
            { excerpt: c.quote.slice(0, cut), factId, relation: "supports" as const },
            { excerpt: c.quote.slice(cut).trim(), factId, relation: "contradicts" as const },
          ];
        }
        return [{ excerpt: c.quote, factId, relation: c.label === "accurate" ? ("supports" as const) : c.label === "inaccurate" ? ("contradicts" as const) : ("none" as const) }];
      }),
      relevantFactIds: ex.expected.coverageGapFactIds.map((id) => `${ex.brand}-${id}`),
      namesakes: ex.expected.brandConfusion ? [{ name: ex.expected.brandConfusionName!, excerpt: ex.expected.brandConfusionQuote! }] : [],
    };
  }
  return map;
}

describe("labelled evaluation set", () => {
  it("has 20 to 40 examples covering every label, with quotes taken from the answers", () => {
    expect(set.examples.length).toBeGreaterThanOrEqual(20);
    expect(set.examples.length).toBeLessThanOrEqual(40);
    const labels = new Set(set.examples.flatMap((e) => e.expected.claims.map((c) => c.label)));
    expect([...labels].sort()).toEqual(["accurate", "inaccurate", "partly_accurate", "unverifiable"]);
    expect(set.examples.some((e) => e.expected.visibilityGap)).toBe(true);
    expect(set.examples.some((e) => e.expected.coverageGapFactIds.length > 0)).toBe(true);
    expect(set.examples.some((e) => e.expected.brandConfusion)).toBe(true);
    for (const e of set.examples) {
      expect(set.brands[e.brand], e.id).toBeDefined();
      for (const c of e.expected.claims) expect(e.answer, e.id).toContain(c.quote);
      for (const id of e.expected.coverageGapFactIds) expect(set.brands[e.brand].facts.some((f) => f.id === id), e.id).toBe(true);
      if (e.expected.brandConfusion) expect(e.answer, e.id).toContain(e.expected.brandConfusionQuote);
      if (e.question.type === "discovery") expect(e.question.text.includes(set.brands[e.brand].name), e.id).toBe(false);
    }
  });

  it("scores a perfect reading with full agreement and no false accusations", async () => {
    const readings = perfectReading();
    const { score } = await runEval(set, async ({ items }) => Object.fromEntries(items.map((i) => [i.id, readings[i.id]])));
    expect(score.falseInaccurate).toEqual([]);
    expect(score.omissionsAsErrors).toEqual([]);
    for (const p of score.perLabel) expect(p.agreed, p.label).toBe(p.expected);
    expect(formatScore(score)).toMatch(/False "inaccurate" labels:\s+0/);
  });

  it('counts a reading that calls an omission an error, and the "$49 vs $49/month" trap is caught by the number check', async () => {
    const readings = perfectReading();
    // A careless reading: says the visibility-gap answer contradicts a fact, and that "$49" contradicts "$49 per month".
    readings["qa-visibility-gap"] = {
      claims: [{ excerpt: "Popular choices are Beacon, Cadence and Outreachly", factId: "acme-a5", relation: "contradicts" }],
      relevantFactIds: [],
    };
    readings["num-monthly-wording"] = { claims: [{ excerpt: "Acme Pro is $49", factId: "acme-a1", relation: "contradicts" }], relevantFactIds: [] };
    const { score } = await runEval(set, async ({ items }) => Object.fromEntries(items.map((i) => [i.id, readings[i.id]])));
    expect(score.falseInaccurate.map((f) => f.example)).toEqual(["qa-visibility-gap"]);
    expect(score.omissionsAsErrors.map((f) => f.example)).toEqual(["qa-visibility-gap"]);
    // The number check turned the "$49" contradiction into "unverifiable, needs verification", never "inaccurate".
    expect(score.disagreements.find((d) => d.example === "num-monthly-wording")).toMatchObject({ expected: "accurate", got: "unverifiable" });
  });
});
