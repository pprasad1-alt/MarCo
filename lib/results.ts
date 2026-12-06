/**
 * Turns a finished snapshot into what the results screen shows:
 * scorecard, ranked findings, and every answer with its findings.
 */
import { namedBrandsOf } from "@/lib/named-brands";
import { accurateNote, findingKindForClaim, findingKindForGap } from "@/lib/findings";
import {
  businessImpact,
  buyerRelevance,
  evidenceStrength,
} from "@/lib/priority";
import { getPrompt, mentionsBrand } from "@/lib/prompts";
import {
  competitorMentions,
  computeScorecard,
  computePlainScorecard,
  type PlainScorecard,
  type CompetitorMention,
  type Metric,
} from "@/lib/scorecard";
import type { SnapshotBundle } from "@/lib/store";
import type {
  AuditRun,
  EvidenceStrength,
  Fact,
  FindingKind,
  FocusArea,
  Prompt,
  RawCitation,
} from "@/lib/types";

export type Finding = {
  id: string;
  kind: FindingKind;
  potential: boolean;
  title: string;
  /** The AI's exact words. */
  quote: string;
  question: string;
  focusArea: FocusArea;
  citations: RawCitation[];
  whyItMatters: string;
  /** Priority, using the same rules as the deep audit. Not set for accurate claims. */
  priority?: {
    relevance: 1 | 2 | 3;
    impact: 1 | 2 | 3;
    strength: EvidenceStrength;
    occurrences: number;
  };
  /** The fact this finding is about (used to count how often it appears). */
  factId?: string | null;
  /** What the website says, when the finding relates to a fact. */
  fact: Pick<Fact, "value" | "sourceUrl"> | null;
  /** The reading said it contradicts a fact, but the numbers match: a person should check it. */
  needsVerification?: boolean;
  /** Visibility gaps: the brands the answer named instead (each appears in the answer). */
  namedInstead?: string[];
};

export type AnswerView = { run: AuditRun; prompt: Prompt; findings: Finding[] };

export type SnapshotResults = {
  scorecard: Metric[];
  /** The same results as four plain questions (what the report shows). */
  plain: PlainScorecard;
  /** Each competitor and the brand, with how many discovery answers named them. */
  competitors: CompetitorMention[];
  topFindings: Finding[];
  answers: AnswerView[];
  counts: Record<FindingKind, number>;
};

const KIND_WEIGHT: Record<FindingKind, number> = {
  inaccurate: 5,
  partly_accurate: 5,
  visibility_gap: 4,
  coverage_gap: 3,
  unverifiable: 2,
  brand_confusion: 4,
  accurate: 0,
};

const FOCUS_WEIGHT: Record<FocusArea, number> = {
  pricing_plans: 3,
  comparisons_alternatives: 3,
  product_features: 2,
  use_cases_customers: 2,
  integrations: 2,
  company_credibility: 1,
};

function lowerFirst(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function whyItMatters(
  kind: FindingKind,
  focusArea: FocusArea,
  ctx: { competitorsNamed: string[]; fact?: Fact; company: string },
): string {
  switch (kind) {
    case "inaccurate":
      if (focusArea === "pricing_plans")
        return `Buyers comparing prices may get the wrong idea about ${ctx.company}'s plans.`;
      if (focusArea === "use_cases_customers")
        return `Buyers may decide ${ctx.company} isn't built for companies like theirs.`;
      if (focusArea === "company_credibility")
        return `Wrong company details can make buyers trust ${ctx.company} less.`;
      return `Buyers may make decisions based on wrong information about ${ctx.company}.`;
    case "visibility_gap":
      return ctx.competitorsNamed.length
        ? `Buyers asking this don't hear about ${ctx.company}, while ${ctx.competitorsNamed.join(", ")} ${ctx.competitorsNamed.length > 1 ? "are" : "is"} named.`
        : `Buyers asking this don't hear about ${ctx.company}.`;
    case "coverage_gap":
      return ctx.fact
        ? `Buyers asking this don't learn something ${ctx.company}'s website says: ${lowerFirst(ctx.fact.value)}.`
        : "The answer leaves out something buyers would want to know.";
    case "unverifiable":
      return `AI tells buyers something we couldn't check against ${ctx.company}'s website. If it's wrong, it sets false expectations.`;
    case "brand_confusion":
      return `Buyers may mix ${ctx.company} up with a different product or company that has the same name.`;
    case "accurate":
      return "AI describes this correctly.";
    case "partly_accurate":
      return `Part of this is right and part contradicts ${ctx.company}'s website, so buyers may get a mixed picture.`;
  }
}

export type ResultsInput = Pick<
  SnapshotBundle,
  "runs" | "claims" | "gaps" | "facts" | "brand" | "extraction"
>;

/**
 * `promptFor` defaults to the prompt library; manually collected samples pass
 * their own questions.
 */
export function buildSnapshotResults(
  bundle: ResultsInput,
  promptFor: (run: AuditRun) => Prompt = (r) => getPrompt(r.promptId),
): SnapshotResults {
  const { runs, claims, gaps, facts, brand } = bundle;
  // Findings name the company ("Tally's website"), so the same text works on share links and the sample.
  const company = brand?.name ?? "the company";
  const site = `${company}'s website`;
  const competitors = brand?.competitors ?? [];
  const factById = new Map(facts.map((f) => [f.id, f]));

  const answers: AnswerView[] = runs.map((run) => {
    const prompt = promptFor(run);
    const answer = run.answer ?? "";
    const competitorsNamed = competitors.filter((c) =>
      mentionsBrand(answer, c),
    );
    const base = {
      question: run.promptText,
      focusArea: prompt.focusArea,
      citations: run.rawCitations,
    };

    const fromClaims: Finding[] = claims
      .filter((c) => c.auditRunId === run.id)
      .map((c) => {
        const kind = findingKindForClaim(c.label);
        const fact = c.matchedFactId
          ? factById.get(c.matchedFactId)
          : undefined;
        return {
          ...base,
          id: c.id,
          kind,
          potential: c.potential,
          title:
            kind === "inaccurate"
              ? `May conflict with ${site}`
              : kind === "partly_accurate"
                ? `Partly matches ${site}`
              : kind === "accurate"
                ? accurateNote(company, !c.potential)
                : kind === "brand_confusion"
                  ? "Describes a different product with the same name"
                  : c.needsVerification
                    ? `Needs verification: the numbers match ${site}`
                    : "Claim we couldn't check",
          quote: c.answerExcerpt,
          whyItMatters: c.needsVerification
            ? `MarCo's reading flagged this as a conflict, but the numbers match ${site}, so it isn't called inaccurate. Check the wording yourself.`
            : whyItMatters(kind, prompt.focusArea, { competitorsNamed, fact, company }),
          ...(c.needsVerification ? { needsVerification: true } : {}),
          fact: fact ? { value: fact.value, sourceUrl: fact.sourceUrl } : null,
          factId: fact?.id ?? null,
        };
      });

    const fromGaps: Finding[] = gaps
      .filter((g) => g.auditRunId === run.id)
      .map((g) => {
        const kind = findingKindForGap(g.type);
        const fact = g.expectedFactId
          ? factById.get(g.expectedFactId)
          : undefined;
        return {
          ...base,
          id: g.id,
          kind,
          potential: g.potential,
          title:
            kind === "visibility_gap"
              ? `${company} wasn't included in this answer`
              : `Left out: ${fact?.value ?? "a relevant fact"}`,
          // A coverage gap is about what's missing, so it quotes nothing from the answer.
          quote: kind === "visibility_gap" ? answer : "",
          ...(kind === "visibility_gap" ? { namedInstead: namedBrandsOf(run).slice(0, 6) } : {}),
          whyItMatters: whyItMatters(kind, prompt.focusArea, {
            competitorsNamed,
            fact,
            company,
          }),
          fact: fact ? { value: fact.value, sourceUrl: fact.sourceUrl } : null,
          factId: fact?.id ?? null,
        };
      });

    return { run, prompt, findings: [...fromClaims, ...fromGaps] };
  });

  const all = answers.flatMap((a) => a.findings);

  // Priority line for each finding. A wrong or missing fact counts every answer it appears in;
  // other findings belong to one answer. (A snapshot runs each question once, so evidence is usually low.)
  for (const f of all) {
    if (f.kind === "accurate") continue;
    const occurrences =
      (f.kind === "inaccurate" || f.kind === "partly_accurate" || f.kind === "coverage_gap") && f.factId
        ? all.filter((o) => o.kind === f.kind && o.factId === f.factId).length
        : 1;
    f.priority = {
      relevance: buyerRelevance(f.kind, f.focusArea),
      impact: businessImpact(f.kind, f.focusArea),
      strength: evidenceStrength({
        occurrences,
        needsFact: f.kind !== "visibility_gap",
        confirmedFact: Boolean(f.factId && factById.get(f.factId)?.confirmed),
        cited: f.citations.length > 0,
        needsVerification: f.needsVerification,
      }),
      occurrences,
    };
  }
  const score = (f: Finding) =>
    KIND_WEIGHT[f.kind] * 10 + FOCUS_WEIGHT[f.focusArea];
  // Top findings are issues: never accurate claims, and "Couldn't check" only when the numbers need a person's check.
  const ranked = all
    .filter((f) => f.kind !== "accurate" && (f.kind !== "unverifiable" || f.needsVerification))
    .sort((a, b) => score(b) - score(a));

  // Top 3: the strongest finding of each kind first (variety), then by score.
  const top: Finding[] = [];
  for (const f of ranked)
    if (top.length < 3 && !top.some((t) => t.kind === f.kind)) top.push(f);
  for (const f of ranked) if (top.length < 3 && !top.includes(f)) top.push(f);
  top.sort((a, b) => score(b) - score(a));

  const counts = {
    accurate: 0,
    partly_accurate: 0,
    inaccurate: 0,
    unverifiable: 0,
    visibility_gap: 0,
    coverage_gap: 0,
    brand_confusion: 0,
  } as Record<FindingKind, number>;
  for (const f of all) counts[f.kind] += 1;

  // The company's own website: its domain plus the pages its facts were read from.
  const ownHosts = [
    brand?.url,
    ...facts.map((f) => f.sourceUrl),
    ...bundle.extraction.map((p) => p.url),
  ].flatMap((u) => {
    try {
      return u ? [new URL(u).hostname.replace(/^www\./, "")] : [];
    } catch {
      return [];
    }
  });
  const scoreInput = {
    runs,
    promptFor,
    claims,
    gaps,
    competitors,
    brandName: brand?.name,
    ownHosts: [...new Set(ownHosts)],
  };

  return {
    scorecard: computeScorecard(scoreInput),
    plain: computePlainScorecard({ ...scoreInput, site: siteHost(brand?.url), factsExist: facts.length > 0 }),
    competitors: competitorMentions(scoreInput),
    topFindings: top,
    answers,
    counts,
  };
}

function siteHost(url: string | null | undefined): string | null {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
}

/**
 * Issues whose underlying fact changed after the audit (edited, rejected or no
 * longer confirmed). They're flagged for re-checking rather than silently relabeled.
 */
export function staleIssueIds(bundle: SnapshotBundle): Set<string> {
  const factById = new Map(bundle.facts.map((f) => [f.id, f]));
  const stale = new Set<string>();
  for (const issue of bundle.issues) {
    const claims = bundle.claims.filter((c) => issue.claimIds.includes(c.id));
    const gaps = bundle.gaps.filter((g) => issue.gapIds.includes(g.id));
    const changed =
      claims.some((c) => {
        if (!c.matchedFactId) return false;
        const f = factById.get(c.matchedFactId);
        return (
          !f || f.rejected || !f.confirmed || f.version !== c.matchedFactVersion
        );
      }) ||
      gaps.some((g) => {
        if (!g.expectedFactId) return false;
        const f = factById.get(g.expectedFactId);
        return !f || f.rejected || !f.confirmed;
      });
    if (changed) stale.add(issue.id);
  }
  return stale;
}
