/**
 * The labelled evaluation (npm run eval): runs MarCo's real answer reading and
 * labelling rules on hand-labelled examples (evals/labeled.json) and compares.
 *
 * What matters most is trust, so two numbers are reported separately (target 0):
 *  - false "inaccurate" labels: MarCo called a claim inaccurate when the person didn't;
 *  - omissions treated as errors: an "inaccurate" label in an answer whose real problem
 *    was something missing (a visibility or coverage gap).
 */
import { z } from "zod";
import { classifyAnswer } from "@/lib/classify";
import { AnswerAnalysis, FactType, FocusArea, QuestionType, type Claim, type Fact } from "@/lib/types";

const Label = z.enum(["accurate", "partly_accurate", "inaccurate", "unverifiable"]);

export const LabeledSet = z.object({
  version: z.number(),
  description: z.string().optional(),
  brands: z.record(
    z.string(),
    z.object({
      name: z.string(),
      competitors: z.array(z.string()).default([]),
      facts: z.array(z.object({ id: z.string(), factType: FactType, value: z.string(), confirmed: z.boolean() })),
    }),
  ),
  examples: z
    .array(
      z.object({
        id: z.string(),
        source: z.string(),
        brand: z.string(),
        question: z.object({ type: QuestionType, text: z.string(), focusArea: FocusArea.optional() }),
        answer: z.string(),
        expected: z.object({
          claims: z.array(z.object({ quote: z.string(), label: Label })),
          visibilityGap: z.boolean(),
          coverageGapFactIds: z.array(z.string()),
          /** The answer describes a different product with the same name (analysis v3). */
          brandConfusion: z.boolean().default(false),
          /** A passage that describes the other product (word for word), for brand confusion examples. */
          brandConfusionQuote: z.string().optional(),
          /** The other product's name, e.g. "QuillPrime". */
          brandConfusionName: z.string().optional(),
          /** Rankings and recommendations that must not show as findings (analysis v4). */
          opinions: z.array(z.string()).default([]),
          /** Lines that aren't claims and must not show as "Couldn't check" (short list items, website names, "Everything in Pro"). */
          nonClaims: z.array(z.string()).default([]),
        }),
        note: z.string().optional(),
      }),
    )
    .min(1),
});
export type LabeledSet = z.infer<typeof LabeledSet>;
export type Example = LabeledSet["examples"][number];

export type ExampleOutcome = {
  id: string;
  claims: { quote: string; expected: z.infer<typeof Label> | null; got: Claim["label"] | "not found"; needsVerification?: boolean }[];
  visibilityGap: { expected: boolean; got: boolean };
  coverageGaps: { expected: string[]; got: string[] };
  brandConfusion: { expected: boolean; got: boolean };
  /** Opinions that wrongly showed as findings. */
  opinionsShown: string[];
  nonClaimsShown: string[];
};

export type EvalScore = {
  examples: number;
  perLabel: { label: string; expected: number; agreed: number }[];
  falseInaccurate: { example: string; quote: string; expected: string }[];
  omissionsAsErrors: { example: string; quote: string }[];
  disagreements: { example: string; what: string; expected: string; got: string }[];
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\s*\[\d+(?:\s*,\s*\d+)*\]/g, "")
    .replace(/[^\p{L}\p{N}$€£%.\s]/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/[.\s]+$/, "")
    .trim();

function sameClaim(a: string, b: string): boolean {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  if (x.includes(y) || y.includes(x)) return true;
  const tx = new Set(x.split(" "));
  const ty = new Set(y.split(" "));
  const shared = [...tx].filter((t) => ty.has(t)).length;
  return shared / Math.max(tx.size, ty.size) >= 0.6;
}

export function brandFacts(set: LabeledSet, brandKey: string): Fact[] {
  return set.brands[brandKey].facts.map((f) => ({
    id: `${brandKey}-${f.id}`,
    brandId: brandKey,
    factType: f.factType,
    value: f.value,
    sourceUrl: `https://${brandKey}.example/`,
    confirmed: f.confirmed,
    version: 1,
    confirmedAt: f.confirmed ? "2026-11-30T00:00:00.000Z" : null,
  }));
}

/** Applies MarCo's labelling rules to one example, given the reading (analysis) of its answer. */
export function labelExample(set: LabeledSet, ex: Example, analysis: AnswerAnalysis): ExampleOutcome {
  const brand = set.brands[ex.brand];
  const facts = brandFacts(set, ex.brand);
  const { claims, gaps } = classifyAnswer({
    run: { id: ex.id, answer: ex.answer },
    prompt: { type: ex.question.type, focusArea: ex.question.focusArea },
    brandName: brand.name,
    facts,
    analysis,
    factsReviewed: true,
  });
  const used = new Set<number>();
  const confusion = claims.filter((c) => c.label === "brand_confusion");
  const aboutBrand = claims.filter((c) => c.label !== "brand_confusion");
  const rows: ExampleOutcome["claims"] = ex.expected.claims.map((e) => {
    const i = aboutBrand.findIndex((c, n) => !used.has(n) && sameClaim(c.answerExcerpt, e.quote));
    if (i === -1) return { quote: e.quote, expected: e.label, got: "not found" as const };
    used.add(i);
    return { quote: e.quote, expected: e.label, got: aboutBrand[i].label, ...(aboutBrand[i].needsVerification ? { needsVerification: true } : {}) };
  });
  // Claims MarCo found that the person didn't label (only matter if called inaccurate).
  aboutBrand.forEach((c, n) => {
    if (!used.has(n)) rows.push({ quote: c.answerExcerpt, expected: null, got: c.label });
  });
  const prefix = `${ex.brand}-`;
  return {
    id: ex.id,
    claims: rows,
    visibilityGap: { expected: ex.expected.visibilityGap, got: gaps.some((g) => g.type === "visibility") },
    coverageGaps: {
      expected: [...ex.expected.coverageGapFactIds].sort(),
      got: gaps.filter((g) => g.type === "coverage" && g.expectedFactId).map((g) => g.expectedFactId!.replace(prefix, "")).sort(),
    },
    brandConfusion: { expected: ex.expected.brandConfusion, got: confusion.length > 0 },
    opinionsShown: ex.expected.opinions.filter((o) => claims.some((c) => sameClaim(c.answerExcerpt, o))),
    nonClaimsShown: ex.expected.nonClaims.filter((o) => claims.some((c) => sameClaim(c.answerExcerpt, o))),
  };
}

export function score(set: LabeledSet, outcomes: ExampleOutcome[]): EvalScore {
  const labels = ["accurate", "partly_accurate", "inaccurate", "unverifiable"] as const;
  const perLabel: EvalScore["perLabel"] = labels.map((label) => {
    const rows = outcomes.flatMap((o) => o.claims.filter((c) => c.expected === label));
    return { label, expected: rows.length, agreed: rows.filter((c) => c.got === label).length };
  });
  const visExpected = outcomes.filter((o) => o.visibilityGap.expected);
  perLabel.push({ label: "visibility gap", expected: visExpected.length, agreed: visExpected.filter((o) => o.visibilityGap.got).length });
  const covExpected = outcomes.flatMap((o) => o.coverageGaps.expected.map((id) => ({ o, id })));
  perLabel.push({ label: "coverage gap", expected: covExpected.length, agreed: covExpected.filter(({ o, id }) => o.coverageGaps.got.includes(id)).length });
  const bcExpected = outcomes.filter((o) => o.brandConfusion.expected);
  perLabel.push({ label: "brand confusion", expected: bcExpected.length, agreed: bcExpected.filter((o) => o.brandConfusion.got).length });
  const opinions = set.examples.flatMap((e) => e.expected.opinions);
  perLabel.push({ label: "opinion hidden", expected: opinions.length, agreed: opinions.length - outcomes.reduce((n, o) => n + o.opinionsShown.length, 0) });
  const nonClaims = set.examples.flatMap((e) => e.expected.nonClaims);
  perLabel.push({ label: "non-claim skipped", expected: nonClaims.length, agreed: nonClaims.length - outcomes.reduce((n, o) => n + o.nonClaimsShown.length, 0) });

  const falseInaccurate: EvalScore["falseInaccurate"] = [];
  const omissionsAsErrors: EvalScore["omissionsAsErrors"] = [];
  const disagreements: EvalScore["disagreements"] = [];
  for (const o of outcomes) {
    const ex = set.examples.find((e) => e.id === o.id)!;
    const gapOnly = (ex.expected.visibilityGap || ex.expected.coverageGapFactIds.length > 0) && !ex.expected.claims.some((c) => c.label === "inaccurate");
    for (const c of o.claims) {
      // Partly accurate also states a contradiction, so it counts as a false "inaccurate" unless the
      // person also saw a contradiction (inaccurate or partly accurate) in that sentence.
      const wrong = (l: string | null | undefined) => l === "inaccurate" || l === "partly_accurate";
      if (wrong(c.got) && !wrong(c.expected)) {
        falseInaccurate.push({ example: o.id, quote: c.quote, expected: c.expected ?? "not a labelled claim" });
        if (gapOnly) omissionsAsErrors.push({ example: o.id, quote: c.quote });
      }
      if (c.expected && c.got !== c.expected) disagreements.push({ example: o.id, what: `“${c.quote}”`, expected: c.expected, got: c.got });
    }
    if (o.visibilityGap.expected !== o.visibilityGap.got) {
      disagreements.push({ example: o.id, what: "visibility gap", expected: String(o.visibilityGap.expected), got: String(o.visibilityGap.got) });
    }
    for (const q of o.opinionsShown) disagreements.push({ example: o.id, what: `“${q}”`, expected: "opinion (not shown)", got: "shown as a finding" });
    for (const q of o.nonClaimsShown) disagreements.push({ example: o.id, what: `“${q}”`, expected: "not a claim (not shown)", got: "shown as a claim" });
    if (o.brandConfusion.expected !== o.brandConfusion.got) {
      disagreements.push({ example: o.id, what: "brand confusion", expected: String(o.brandConfusion.expected), got: String(o.brandConfusion.got) });
    }
    if (o.coverageGaps.expected.join() !== o.coverageGaps.got.join()) {
      disagreements.push({ example: o.id, what: "coverage gaps", expected: o.coverageGaps.expected.join(", ") || "none", got: o.coverageGaps.got.join(", ") || "none" });
    }
  }
  return { examples: outcomes.length, perLabel, falseInaccurate, omissionsAsErrors, disagreements };
}

/** The plain-text table `npm run eval` prints. */
export function formatScore(s: EvalScore): string {
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "n/a");
  const lines = [
    `Examples: ${s.examples}`,
    "",
    "Label            Expected  Agreed  Agreement",
    ...s.perLabel.map((p) => `${p.label.padEnd(16)} ${String(p.expected).padStart(8)}  ${String(p.agreed).padStart(6)}  ${pct(p.agreed, p.expected).padStart(9)}`),
    "",
    `False "inaccurate" labels:   ${s.falseInaccurate.length}   (target 0)`,
    `Omissions treated as errors: ${s.omissionsAsErrors.length}   (target 0)`,
  ];
  for (const f of s.falseInaccurate) lines.push(`  ! ${f.example}: “${f.quote}” (person said: ${f.expected})`);
  if (s.disagreements.length) {
    lines.push("", "Disagreements:");
    for (const d of s.disagreements) lines.push(`  - ${d.example}: ${d.what}: expected ${d.expected}, MarCo said ${d.got}`);
  }
  return lines.join("\n");
}

/**
 * Runs the whole set. `read` reads up to 5 answers for one brand in one call
 * (lib/live.ts liveAnalysisBatch in real runs).
 */
export async function runEval(
  set: LabeledSet,
  read: (input: { brandName: string; facts: Fact[]; items: { id: string; question: string; answer: string }[] }) => Promise<Record<string, AnswerAnalysis>>,
): Promise<{ outcomes: ExampleOutcome[]; score: EvalScore }> {
  const outcomes: ExampleOutcome[] = [];
  for (const brandKey of Object.keys(set.brands)) {
    const examples = set.examples.filter((e) => e.brand === brandKey);
    for (let i = 0; i < examples.length; i += 5) {
      const batch = examples.slice(i, i + 5);
      const analyses = await read({
        brandName: set.brands[brandKey].name,
        facts: brandFacts(set, brandKey),
        items: batch.map((e) => ({ id: e.id, question: e.question.text, answer: e.answer })),
      });
      for (const e of batch) outcomes.push(labelExample(set, e, analyses[e.id]));
    }
  }
  return { outcomes, score: score(set, outcomes) };
}

/** Saved readings (evals/recorded/readings.json): replayed by `npm run eval -- --recorded`, with no Gemini call. */
export const RecordedReadings = z.object({
  readings: z.record(
    z.string(),
    z.object({ source: z.enum(["recorded", "mocked"]), analysisPromptVersion: z.string(), note: z.string().optional(), analysis: AnswerAnalysis }),
  ),
});
export type RecordedReadings = z.infer<typeof RecordedReadings>;

/**
 * The labelled examples that have a saved reading, run through MarCo's labelling rules.
 * No AI call: the reading comes from the file. Examples without one are listed as skipped.
 */
export async function runRecordedEval(set: LabeledSet, saved: RecordedReadings): Promise<{ outcomes: ExampleOutcome[]; score: EvalScore; skipped: string[] }> {
  const covered = { ...set, examples: set.examples.filter((e) => saved.readings[e.id]) };
  const skipped = set.examples.filter((e) => !saved.readings[e.id]).map((e) => e.id);
  const { outcomes, score } = await runEval(covered, async ({ items }) =>
    Object.fromEntries(items.map((i) => [i.id, saved.readings[i.id].analysis])),
  );
  return { outcomes, score, skipped };
}
