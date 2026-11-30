/**
 * Priority rules (CLAUDE.md "Corrective action card fields"): buyer relevance 1-3,
 * business impact 1-3, evidence strength high/medium/low. Shared by the snapshot
 * (top findings) and the deep audit (ranked issues).
 */
import type { EvidenceStrength, FindingKind, FocusArea, Issue } from "@/lib/types";

export type IssueKind = Exclude<FindingKind, "accurate">;

export type EvidenceInput = {
  /** How many runs (answers) showed the issue. */
  occurrences: number;
  /** The finding is about a fact (inaccurate, coverage gap, unverifiable claim). Visibility gaps need no fact. */
  needsFact: boolean;
  /** That fact was confirmed by the company. */
  confirmedFact: boolean;
  /** At least one of the answers listed sources. */
  cited: boolean;
  /** The number double check disagreed with the reading. */
  needsVerification?: boolean;
};

/** The rule, in words (shown in the evidence tooltip). */
export const EVIDENCE_RULE =
  "High: seen in at least 2 runs, and based on a fact you confirmed (or a visibility gap, which needs no fact). " +
  "Medium: seen in at least 2 runs, or seen once with a confirmed fact and cited sources. " +
  "Low: everything else, including findings marked \u201cneeds verification\u201d.";

/** Evidence strength from clear rules: repeat runs, a confirmed fact, citations. */
export function evidenceStrength(e: EvidenceInput): EvidenceStrength {
  if (e.needsVerification) return "low";
  const basis = !e.needsFact || e.confirmedFact;
  if (e.occurrences >= 2 && basis) return "high";
  if (e.occurrences >= 2 || (e.confirmedFact && e.cited)) return "medium";
  return "low";
}

const FOCUS_RELEVANCE: Record<FocusArea, 1 | 2 | 3> = {
  pricing_plans: 3,
  comparisons_alternatives: 3,
  product_features: 2,
  use_cases_customers: 2,
  integrations: 2,
  company_credibility: 1,
};

/** Buyer relevance 1-3: discovery questions and pricing/comparisons matter most to buyers. */
export function buyerRelevance(kind: IssueKind, focusArea: FocusArea): 1 | 2 | 3 {
  if (kind === "visibility_gap" || kind === "brand_confusion") return 3;
  return FOCUS_RELEVANCE[focusArea];
}

/** Business impact 1-3: a wrong fact hurts most; an unverifiable claim least. */
export function businessImpact(kind: IssueKind, focusArea: FocusArea): 1 | 2 | 3 {
  switch (kind) {
    case "inaccurate":
      return 3;
    case "visibility_gap":
      return focusArea === "pricing_plans" || focusArea === "comparisons_alternatives" ? 3 : 2;
    case "coverage_gap":
      return 2;
    case "unverifiable":
      return 1;
    case "brand_confusion":
      // Buyers may read about the wrong product under your name.
      return 3;
  }
}

const STRENGTH_WEIGHT: Record<EvidenceStrength, number> = { high: 3, medium: 2, low: 1 };

export function priorityScore(i: Pick<Issue, "relevance" | "impact" | "evidenceStrength">): number {
  return i.relevance * i.impact * STRENGTH_WEIGHT[i.evidenceStrength];
}
