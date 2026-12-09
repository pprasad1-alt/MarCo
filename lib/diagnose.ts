/**
 * Diagnosis: classified findings -> ranked issues -> corrective actions (+ drafts).
 *
 * All decisions here are rules in code (tested), following CLAUDE.md:
 *  - Omissions are gaps, never errors.
 *  - If the website already states the fact clearly, recommend investigation,
 *    not new content.
 *  - "No correction recommended" and "Further investigation needed" are valid outcomes.
 *  - Drafts only use CONFIRMED facts, and every sentence is claim-checked.
 *
 * The only AI-dependent part is the content check (does the site state the fact
 * clearly?). In mock mode it comes from the fixture; live mode will ask Gemini.
 */
import { citedListings, onSitePage, ownHosts, type CitedListing } from "@/lib/visibility-fix";
import { checkDraftClaims, factSentence } from "@/lib/drafts";
import { templateFormatDraft } from "@/lib/draft-templates";
import { liveContentCheck } from "@/lib/live";
import { type ModeInfo } from "@/lib/mode";
import { MOCK_FIXTURE } from "@/lib/mock";
import { getPrompt } from "@/lib/prompts";
import { businessImpact, buyerRelevance, evidenceStrength, priorityScore } from "@/lib/priority";
export { businessImpact, buyerRelevance, evidenceStrength, priorityScore };
import type {
  Action,
  ActionOutcome,
  AuditRun,
  Brand,
  Claim,
  ContentCheckResult,
  Draft,
  ExtractedPage,
  Fact,
  FactType,
  FindingKind,
  FocusArea,
  Gap,
  Issue,
} from "@/lib/types";

/** Inaccurate or partly accurate: the finding contradicts a fact. */
const contradicts = (k: string) => k === "inaccurate" || k === "partly_accurate";


// ---------------------------------------------------------------------------
// Content check
// ---------------------------------------------------------------------------

export type ContentCheck = { result: ContentCheckResult; note: string };

/** Does the website already state this fact clearly? */
export async function checkWebsiteContent(
  fact: Fact,
  brand: Pick<Brand, "id">,
  pages: ExtractedPage[],
  mode: ModeInfo,
): Promise<ContentCheck> {
  if (mode.mode !== "MOCK") return liveContentCheck(fact, pages);
  const key = fact.id.startsWith(`${brand.id}-`) ? fact.id.slice(brand.id.length + 1) : fact.id;
  const fixture = MOCK_FIXTURE.contentChecks[key];
  if (fixture && fact.version === 1) return fixture;
  // Edited or unknown facts: is the exact wording on its source page?
  const page = pages.find((p) => p.url === fact.sourceUrl);
  if (page && page.content.toLowerCase().includes(fact.value.toLowerCase())) {
    return { result: "stated_clearly", note: `Your page “${page.title}” states this.` };
  }
  return page
    ? { result: "stated_unclearly", note: `Your page “${page.title}” doesn't state this in these words.` }
    : { result: "not_stated", note: "We couldn't find this on the pages we read." };
}

// ---------------------------------------------------------------------------
// Grouping and priority
// ---------------------------------------------------------------------------

type Occurrence = { run: AuditRun; claim?: Claim; gap?: Gap };

type Group = {
  key: string;
  kind: Exclude<FindingKind, "accurate">;
  fact?: Fact;
  promptId: string;
  occurrences: Occurrence[];
};

function normalizeText(s: string): string {
  return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

// ---------------------------------------------------------------------------
// Destinations and drafts
// ---------------------------------------------------------------------------

const DESTINATION_FOR_FACT: Record<FactType, string> = {
  pricing: "Pricing page",
  use_case: "Homepage, in a clear “who it's for” line near the top",
  customer: "Homepage",
  integration: "Integrations page",
  product_feature: "Features page",
  company: "About page",
  competitor_positioning: "Comparison page",
  other: "The page that covers this topic",
};

const FACT_TYPES_FOR_FOCUS: Record<FocusArea, FactType[]> = {
  pricing_plans: ["pricing"],
  use_cases_customers: ["use_case", "customer"],
  product_features: ["product_feature"],
  integrations: ["integration"],
  comparisons_alternatives: ["use_case", "product_feature", "pricing"],
  company_credibility: ["company", "customer"],
};

/** Third-party sites the AI cited in these answers (not the brand's own site), most-cited first. */
function thirdPartySources(occurrences: Occurrence[], brand: Brand, facts: Fact[]): string[] {
  return citedListings(uniqueRuns(occurrences), ownHosts(brand, facts), 50).map((l) => l.domain);
}

function uniqueRuns(occurrences: Occurrence[]): AuditRun[] {
  return [...new Map(occurrences.map((o) => [o.run.id, o.run])).values()];
}

/** The first draft: a page section built by fixed rules (heading, sentences, bullets), with its claim links. */
function buildDraft(brand: Brand, facts: Fact[], kind: FindingKind) {
  return templateFormatDraft("page_section", { brandName: brand.name, category: brand.category, facts, kind });
}

const FOCUS_RELEVANCE_FOR_ACCURATE: Record<FocusArea, 1 | 2 | 3> = {
  pricing_plans: 3,
  comparisons_alternatives: 3,
  product_features: 2,
  use_cases_customers: 2,
  integrations: 2,
  company_credibility: 1,
};

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

export type DiagnosisInput = {
  auditId: string;
  brand: Brand;
  facts: Fact[];
  runs: AuditRun[];
  claims: Claim[];
  gaps: Gap[];
  pages: ExtractedPage[];
  mode: ModeInfo;
};

export type Diagnosis = { issues: Issue[]; actions: Action[]; drafts: Draft[] };

export async function diagnose({ auditId, brand, facts: allFacts, runs, claims, gaps, pages, mode }: DiagnosisInput): Promise<Diagnosis> {
  const facts = allFacts.filter((f) => !f.rejected);
  const factById = new Map(facts.map((f) => [f.id, f]));
  const runById = new Map(runs.map((r) => [r.id, r]));
  const groups = new Map<string, Group>();

  const add = (key: string, g: Omit<Group, "key" | "occurrences">, occ: Occurrence) => {
    const existing = groups.get(key) ?? { ...g, key, occurrences: [] };
    if (!existing.occurrences.some((o) => o.run.id === occ.run.id)) existing.occurrences.push(occ);
    groups.set(key, existing);
  };

  for (const claim of claims) {
    const run = runById.get(claim.auditRunId);
    if (!run || claim.label === "accurate") continue;
    if (claim.label === "brand_confusion") {
      add(`brand_confusion:${run.promptId}`, { kind: "brand_confusion", promptId: run.promptId }, { run, claim });
    } else if ((claim.label === "inaccurate" || claim.label === "partly_accurate") && claim.matchedFactId) {
      add(`${claim.label}:${claim.matchedFactId}`, { kind: claim.label, fact: factById.get(claim.matchedFactId), promptId: run.promptId }, { run, claim });
    } else {
      add(`unverifiable:${run.promptId}:${normalizeText(claim.answerExcerpt)}`, { kind: "unverifiable", promptId: run.promptId }, { run, claim });
    }
  }
  for (const gap of gaps) {
    const run = runById.get(gap.auditRunId);
    if (!run) continue;
    if (gap.type === "visibility") {
      add(`visibility:${run.promptId}`, { kind: "visibility_gap", promptId: run.promptId }, { run, gap });
    } else if (gap.expectedFactId) {
      add(`coverage:${gap.expectedFactId}`, { kind: "coverage_gap", fact: factById.get(gap.expectedFactId), promptId: run.promptId }, { run, gap });
    }
  }

  const issues: Issue[] = [];
  const actions: Action[] = [];
  const drafts: Draft[] = [];

  const ordered = [...groups.values()].map((g) => {
    const prompt = getPrompt(g.promptId);
    const relevance = buyerRelevance(g.kind, prompt.focusArea);
    const impact = businessImpact(g.kind, prompt.focusArea);
    const strength = evidenceStrength({
      occurrences: g.occurrences.length,
      needsFact: g.kind !== "visibility_gap" && g.kind !== "brand_confusion",
      confirmedFact: Boolean(g.fact?.confirmed),
      cited: g.occurrences.some((o) => o.run.rawCitations.length > 0),
      needsVerification: g.occurrences.some((o) => o.claim?.needsVerification),
    });
    return { g, prompt, relevance, impact, strength, score: priorityScore({ relevance, impact, evidenceStrength: strength }) };
  });
  ordered.sort((a, b) => b.score - a.score);

  // Live content checks are separate Gemini calls: run them all at once, up front.
  const checks = new Map<string, Promise<ContentCheck>>();
  for (const { g, strength } of ordered) {
    if ((contradicts(g.kind) || g.kind === "coverage_gap") && g.fact?.confirmed && strength !== "low" && !checks.has(g.fact.id)) {
      checks.set(g.fact.id, checkWebsiteContent(g.fact, brand, pages, mode));
    }
  }
  await Promise.all(checks.values());

  for (const [n, { g, prompt, relevance, impact, strength }] of ordered.entries()) {
    const first = g.occurrences[0];
    const issueId = `${auditId}-i${n + 1}`;
    const count = g.occurrences.length;
    // Gaps and unverifiable claims are per question; wrong or missing facts can span questions.
    const perQuestion = g.kind === "visibility_gap" || g.kind === "unverifiable" || g.kind === "brand_confusion";
    const pool = perQuestion ? runs.filter((r) => r.promptId === g.promptId).length : runs.length;
    const times = perQuestion ? `${count} of ${pool} runs of this question` : `${count} of ${pool} answers`;
    const excerpt = first.claim?.answerExcerpt ?? (first.run.answer ?? "").split(/(?<=[.!?])\s+/)[0];

    const observedIssue =
      contradicts(g.kind)
        ? `AI answers contradict your fact “${g.fact?.value ?? "unknown"}”`
        : g.kind === "coverage_gap"
          ? `AI answers leave out “${g.fact?.value ?? "a relevant fact"}”`
          : g.kind === "visibility_gap"
            ? `You aren't included when buyers ask “${first.run.promptText}”`
            : g.kind === "brand_confusion"
              ? `AI answers describe a different product with your name: “${excerpt}”`
              : `AI makes a claim we can't check: “${excerpt}”`;

    issues.push({
      id: issueId,
      auditId,
      kind: g.kind,
      observedIssue,
      claimIds: g.occurrences.flatMap((o) => (o.claim ? [o.claim.id] : [])),
      gapIds: g.occurrences.flatMap((o) => (o.gap ? [o.gap.id] : [])),
      evidenceExcerpt: excerpt,
      relevance,
      impact,
      evidenceStrength: strength,
      rejectedByUser: false,
    });

    // ----- Decide the action -----
    let outcome: ActionOutcome;
    let destination: string;
    let recommendedAction: string;
    let reason: string;
    let contentCheck: ContentCheck = { result: "not_applicable", note: "This issue isn't about one of your facts." };
    let draftFacts: Fact[] = [];
    let draftDestination: string | undefined;
    let listings: CitedListing[] = [];

    if ((contradicts(g.kind) || g.kind === "coverage_gap") && g.fact) {
      const fact = g.fact;
      destination = DESTINATION_FOR_FACT[fact.factType];
      if (!fact.confirmed) {
        outcome = "investigate";
        recommendedAction = "Confirm this fact first, then run the audit again.";
        reason = "MarCo only recommends changes based on facts you have confirmed.";
      } else {
        contentCheck = await (checks.get(fact.id) ?? checkWebsiteContent(fact, brand, pages, mode));
        const sources = thirdPartySources(g.occurrences, brand, facts);
        if (strength === "low") {
          outcome = "investigate";
          recommendedAction = "Re-check this in your next audit before changing anything.";
          reason = `It showed up in only ${times}, which isn't enough evidence to act on yet.`;
        } else if (contentCheck.result === "stated_clearly") {
          outcome = "investigate";
          destination = sources.length ? `Third-party sources the AI cited: ${sources.join(", ")}` : "Third-party listings and review sites";
          recommendedAction =
            contradicts(g.kind)
              ? `Find where the wrong information comes from${sources.length ? `, starting with ${sources.join(", ")}` : ""}, and ask them to correct it. Your own page doesn't need new content.`
              : "Check that the page is public and easy for search engines to read, and that your third-party profiles say the same thing.";
          reason = `Your website already states this clearly (${contentCheck.note.replace(/\.$/, "")}), so new content is unlikely to change AI answers. ${
            contradicts(g.kind) ? "The AI is probably repeating an outdated or third-party source." : "The AI may not be picking that page up."
          }`;
        } else {
          outcome = "correction";
          draftFacts = [fact];
          draftDestination = destination;
          const page = destination.charAt(0).toLowerCase() + destination.slice(1);
          if (contradicts(g.kind) && sources.length) {
            // The wrong figure came from someone else's page: fix it there AND make your own page unmistakable.
            destination = `Request a correction from the listing owner (${sources.join(", ")}), and make it explicit on your ${page}`;
            recommendedAction = `Ask ${sources.join(", ")} to correct their listing, and state it plainly on your ${page}: “${factSentence(brand.name, fact)}”`;
          } else {
            recommendedAction = `State it plainly on your ${page}: “${factSentence(brand.name, fact)}”`;
          }
          reason = `${contradicts(g.kind) ? "AI answers contradicted this" : "AI answers left this out"} in ${times}. On your website: ${contentCheck.note.charAt(0).toLowerCase() + contentCheck.note.slice(1)} A clear, specific statement gives AI assistants something accurate to repeat.`;
        }
      }
    } else if (g.kind === "visibility_gap") {
      const page = onSitePage(prompt.id, brand);
      listings = citedListings(uniqueRuns(g.occurrences), ownHosts(brand, facts));
      destination = page;
      const relevant = facts.filter((f) => f.confirmed && FACT_TYPES_FOR_FOCUS[prompt.focusArea].includes(f.factType));
      const ask = listings.length
        ? ` Then ask to be included in the roundups and listings AI cited for this question: ${listings.map((l) => l.domain).join(", ")}.`
        : "";
      if (strength === "low") {
        outcome = "investigate";
        recommendedAction = "Re-check this in your next audit before creating new content.";
        reason = `You were left out in only ${times}.`;
      } else if (relevant.length === 0) {
        outcome = "investigate";
        recommendedAction = `Confirm the facts that answer this question, then run the audit again.${ask}`;
        reason = "There are no confirmed facts to build a correction from yet.";
      } else {
        outcome = "correction";
        draftFacts = relevant.slice(0, 6);
        draftDestination = `The intro section of ${page.charAt(0).toLowerCase()}${page.slice(1)}`;
        recommendedAction = `Create ${page.charAt(0).toLowerCase()}${page.slice(1)}, using your confirmed facts. MarCo drafted its intro section.${ask}`;
        reason = `You were left out of ${times}. AI assistants can only include you if they find clear, specific information about you, on your site and on the pages they already cite.`;
      }
    } else if (g.kind === "brand_confusion") {
      // Not a wrong fact about the company: a different product with the same name. Never drafted automatically.
      destination = "Your homepage and About page, and your structured data";
      outcome = "investigate";
      recommendedAction = `Make it unmistakable which ${brand.name} you are: use a distinct description next to your name (for example “${brand.name}, the ${brand.category}”), and add Organization structured data with your name, website and logo.`;
      reason = `In ${times}, the AI described a different product or company with the same name. This is a potential finding: MarCo can't tell how often buyers see it, and it isn't an error in what AI says about you.`;
    } else {
      // Unverifiable claim
      destination = "Your team (check internally)";
      if (impact === 1 && strength === "low") {
        outcome = "no_correction";
        recommendedAction = "No correction recommended. Keep an eye on it in your next audit.";
        reason = `It appeared in only ${times} and is unlikely to change a buyer's decision.`;
      } else {
        outcome = "investigate";
        recommendedAction =
          "Check whether this is true. If it is, add it to your website and confirm it as a fact. If it isn't, look for where it comes from.";
        reason = `The AI said this in ${times}, but it doesn't match anything on your website, so MarCo can't tell whether it's right.`;
      }
    }

    const actionId = `${issueId}-a`;
    actions.push({
      id: actionId,
      issueId,
      contentCheckResult: contentCheck.result,
      contentCheckNote: contentCheck.note,
      destination,
      outcome,
      recommendedAction,
      reason,
      status: "Draft",
      ...(draftDestination ? { draftDestination } : {}),
      ...(listings.length ? { citedListings: listings } : {}),
    });

    if (outcome === "correction") {
      const { text, links } = buildDraft(brand, draftFacts, g.kind);
      drafts.push({
        id: `${actionId}-d1`,
        actionId,
        revisionNumber: 1,
        text,
        claimChecks: checkDraftClaims(text, facts, links, "page_section"),
        approvedAt: null,
        exportedAt: null,
        publishedAt: null,
      });
    }
  }

  // Questions where every answer was accurate and complete: "No correction recommended".
  const issuesWithFindings = new Set(ordered.map((o) => o.g.promptId));
  for (const promptId of [...new Set(runs.map((r) => r.promptId))]) {
    if (issuesWithFindings.has(promptId)) continue;
    const promptRuns = runs.filter((r) => r.promptId === promptId && r.status === "completed");
    const runIds = new Set(promptRuns.map((r) => r.id));
    const accurate = claims.filter((c) => runIds.has(c.auditRunId) && c.label === "accurate");
    const runsWithAccurate = new Set(accurate.map((c) => c.auditRunId));
    if (promptRuns.length === 0 || runsWithAccurate.size !== promptRuns.length) continue;
    const prompt = getPrompt(promptId);
    const issueId = `${auditId}-i${issues.length + 1}`;
    issues.push({
      id: issueId,
      auditId,
      kind: "accurate",
      observedIssue: `AI answers to “${promptRuns[0].promptText}” matched your confirmed facts`,
      claimIds: accurate.map((c) => c.id),
      gapIds: [],
      evidenceExcerpt: accurate[0].answerExcerpt,
      relevance: FOCUS_RELEVANCE_FOR_ACCURATE[prompt.focusArea],
      impact: 1,
      evidenceStrength: evidenceStrength({
        occurrences: promptRuns.length,
        needsFact: true,
        confirmedFact: accurate.every((c) => !c.potential),
        cited: promptRuns.some((r) => r.rawCitations.length > 0),
      }),
      rejectedByUser: false,
    });
    actions.push({
      id: `${issueId}-a`,
      issueId,
      contentCheckResult: "not_applicable",
      contentCheckNote: "Nothing to check: the answers were accurate.",
      destination: "None",
      outcome: "no_correction",
      recommendedAction: "No correction recommended. Keep this page as it is.",
      reason: `All ${promptRuns.length} answers to this question were accurate and mentioned nothing that contradicts your facts. Changing content that already works could make it worse.`,
      status: "Draft",
    });
  }

  return { issues, actions, drafts };
}
