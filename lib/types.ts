/**
 * MarCo data types.
 *
 * Each record has a zod schema (used to validate data, e.g. Gemini's JSON
 * output) and a TypeScript type inferred from it, so the two never drift.
 * Field names mirror the planned Supabase tables (see CLAUDE.md / build plan)
 * in camelCase; the database layer maps them to snake_case columns later.
 *
 * Mock and real code paths must both return these exact types.
 */
import { z } from "zod";

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

export const Id = z.string().min(1);
/** ISO 8601 timestamp string, e.g. "2026-11-22T21:00:00.000Z". */
export const Timestamp = z.iso.datetime();
export const HttpUrl = z.url({ protocol: /^https?$/ });

export const FOCUS_AREAS = [
  "product_features",
  "pricing_plans",
  "integrations",
  "comparisons_alternatives",
  "use_cases_customers",
  "company_credibility",
] as const;
export const FocusArea = z.enum(FOCUS_AREAS);
export type FocusArea = z.infer<typeof FocusArea>;

/** Plain-language names for focus areas (sentence case). */
export const FOCUS_AREA_LABELS: Record<FocusArea, string> = {
  product_features: "Product and features",
  pricing_plans: "Pricing and plans",
  integrations: "Integrations",
  comparisons_alternatives: "Comparisons and alternatives",
  use_cases_customers: "Use cases and customers",
  company_credibility: "Company and credibility",
};

/** Discovery/comparison questions NEVER name the brand. */
export const QuestionType = z.enum(["discovery", "fact_verification"]);
export type QuestionType = z.infer<typeof QuestionType>;

export const AuditType = z.enum(["snapshot", "deep", "re_audit"]);
export type AuditType = z.infer<typeof AuditType>;

export const Mode = z.enum(["MOCK", "SIMULATION", "GEMINI_AUDIT"]);
/** Where one answer came from: a MarCo mode, or MANUAL (copied by hand from an assistant's app, for sample reports). */
export const RunMode = z.enum([...Mode.options, "MANUAL"]);

/**
 * brand_confusion: the passage describes a different product or company with the same
 * (or a similar) name, as if it were the company. A potential finding, never an error about the company.
 */
/**
 * partly_accurate: one sentence where part matches a fact and part contradicts one (e.g. "$89… another page
 * says $149"). Only when both a supporting and a contradicting fact exist (lib/classify.ts).
 */
export const ClaimLabel = z.enum(["accurate", "partly_accurate", "inaccurate", "unverifiable", "brand_confusion"]);
export type ClaimLabel = z.infer<typeof ClaimLabel>;

export const GapType = z.enum(["visibility", "coverage"]);
export type GapType = z.infer<typeof GapType>;

export const Score1to3 = z.number().int().min(1).max(3);
export const EvidenceStrength = z.enum(["high", "medium", "low"]);
export type EvidenceStrength = z.infer<typeof EvidenceStrength>;

/** Published is set ONLY by the customer. */
export const ACTION_STATUSES = ["Draft", "In review", "Approved", "Exported", "Published"] as const;
export const ActionStatus = z.enum(ACTION_STATUSES);
export type ActionStatus = z.infer<typeof ActionStatus>;

/**
 * What the UI shows on a finding badge. Before facts are confirmed (free
 * snapshot), badges add "Potential", e.g. "Potential inaccuracy".
 * Omissions (gaps) are never errors.
 */
export const FINDING_KINDS = [
  "accurate",
  "partly_accurate",
  "inaccurate",
  "unverifiable",
  "visibility_gap",
  "coverage_gap",
  "brand_confusion",
] as const;
export const FindingKind = z.enum(FINDING_KINDS);
export type FindingKind = z.infer<typeof FindingKind>;

// ---------------------------------------------------------------------------
// brands
// ---------------------------------------------------------------------------

/**
 * Brand voice, pasted or uploaded on Confirm facts. Private to the company: never on share links
 * or saved backups. Two of MarCo's three kinds of knowledge, kept apart from facts:
 * - rules: tone, wording and terminology only. Never proof of anything.
 * - context: background (audience, positioning). Never stated as a claim.
 * Facts (the third kind) live in the facts table and need confirmation.
 */
export const BrandVoice = z.object({
  rules: z.string().max(4000),
  context: z.string().max(4000).default(""),
  /** The uploaded file's name, when the rules came from a file. */
  fileName: z.string().max(200).nullable().default(null),
  updatedAt: Timestamp,
});
export type BrandVoice = z.infer<typeof BrandVoice>;

export const Brand = z.object({
  id: Id,
  url: HttpUrl,
  name: z.string().min(1),
  category: z.string().min(1),
  competitors: z.array(z.string().min(1)),
  /** Who the company sells to, in plain words, e.g. "mid-sized European companies". */
  buyer: z.string().optional(),
  /** 2 to 3 main use cases, e.g. "measuring Scope 3 emissions". */
  useCases: z.array(z.string().min(1)).optional(),
  /** The account that owns it (a Supabase user id); null until claimed. */
  ownerId: Id.nullable(),
  /** Anonymous snapshots: SHA-256 of the browser's private owner token (the token itself is never stored). */
  ownerTokenHash: z.string().nullable().optional(),
  /** "public": the sample report and saved demo backups, viewable by anyone, read-only. */
  visibility: z.enum(["private", "public"]).optional(),
  createdAt: Timestamp,
  /** When the customer finished reviewing facts. Until then, every finding is "potential". */
  factsReviewedAt: Timestamp.nullable().optional(),
  /** Admin-made prospect report (outreach), with when it was made. */
  prospectAt: Timestamp.nullable().optional(),
  /** Brand voice for drafts (private; lib/brand-voice.ts). */
  brandVoice: BrandVoice.nullable().optional(),
});
export type Brand = z.infer<typeof Brand>;

// ---------------------------------------------------------------------------
// facts
// ---------------------------------------------------------------------------

export const FactType = z.enum([
  "product_feature",
  "pricing",
  "integration",
  "competitor_positioning",
  "use_case",
  "customer",
  "company",
  "other",
]);
export type FactType = z.infer<typeof FactType>;

export const Fact = z.object({
  id: Id,
  brandId: Id,
  factType: FactType,
  value: z.string().min(1),
  /** Page the fact was extracted from. Null only for a fact the founder added without a source. */
  sourceUrl: HttpUrl.nullable(),
  /** Added by the founder on Confirm facts (not read from the website). Never shown on share links. */
  addedByFounder: z.boolean().optional(),
  /** Only confirmed facts can make a claim "inaccurate". */
  confirmed: z.boolean(),
  version: z.number().int().min(1),
  confirmedAt: Timestamp.nullable(),
  /** The customer said this fact is wrong; it is never used to check claims. */
  rejected: z.boolean().optional(),
  /** Short name of what the fact is about, e.g. "SAP", "Starter", "time tracking". Fills question slots. */
  topic: z.string().max(60).nullable().optional(),
});
export type Fact = z.infer<typeof Fact>;

/** Shape Gemini must return when extracting facts (before ids are assigned). */
export const ExtractedFact = Fact.pick({ factType: true, value: true, topic: true }).extend({ sourceUrl: HttpUrl });
export type ExtractedFact = z.infer<typeof ExtractedFact>;

// ---------------------------------------------------------------------------
// prompts (versioned question library)
// ---------------------------------------------------------------------------

export const Prompt = z.object({
  id: Id,
  focusArea: FocusArea,
  type: QuestionType,
  /** e.g. "What are the best {category} tools for a 20-person startup?" */
  questionTemplate: z.string().min(1),
  version: z.number().int().min(1),
  /**
   * Version 2: wording used when a slot in questionTemplate can't be filled from
   * the company's website (e.g. no competitors found). Uses only {brand} and {category}.
   */
  fallbackTemplate: z.string().min(1).optional(),
});
export type Prompt = z.infer<typeof Prompt>;

/** One Gemini or Tavily call made for an audit: what it used, and its estimated cost. */
export const UsageRecord = z.object({
  /** The audit step it was made in, e.g. "asking". */
  step: z.string(),
  at: Timestamp,
  provider: z.enum(["gemini", "tavily"]),
  purpose: z.enum(["answer", "facts", "analysis", "content_check", "site_map", "page_read", "web_search", "draft", "coverage", "clarity", "other"]),
  model: z.string().nullable(),
  /** The answer this call produced, for answer calls. */
  runId: z.string().nullable().optional(),
  inputTokens: z.number().int().nonnegative().default(0),
  outputTokens: z.number().int().nonnegative().default(0),
  /** Google Search queries Gemini ran for grounding. */
  searchQueries: z.number().int().nonnegative().default(0),
  /** Tavily credits. */
  credits: z.number().nonnegative().default(0),
  /** True when Tavily didn't report credits and they were estimated from its pricing rules. */
  creditsEstimated: z.boolean().optional(),
  /** Estimated cost at paid rates (lib/pricing-rates.ts). Null = rate unknown. */
  estCostUsd: z.number().nonnegative().nullable(),
});
export type UsageRecord = z.infer<typeof UsageRecord>;

/** A question exactly as it is (or will be) asked in an audit. Saved on the audit, reused by re-audits. */
export const AuditQuestion = z.object({
  promptId: Id,
  promptVersion: z.number().int().min(1),
  type: QuestionType,
  focusArea: FocusArea,
  text: z.string().trim().min(5).max(300),
  /** True when the fallback wording was used because a slot couldn't be filled. */
  usedFallback: z.boolean().default(false),
});
export type AuditQuestion = z.infer<typeof AuditQuestion>;

// ---------------------------------------------------------------------------
// audits and audit_runs
// ---------------------------------------------------------------------------

export const Audit = z.object({
  id: Id,
  brandId: Id,
  type: AuditType,
  /** Null for the free snapshot, which spans several focus areas. */
  focusArea: FocusArea.nullable(),
  /** For re-audits: the audit being compared against. */
  baselineAuditId: Id.nullable(),
  createdAt: Timestamp,
  /** The mode this audit runs in, fixed at the start so it never switches halfway. */
  mode: Mode.optional(),
  /** Saved as a demo backup (replayable if live services fail), labelled "Saved result from [date]". */
  savedAsBackupAt: Timestamp.optional(),
  /** Version 2 audits: the exact questions, filled from the company's website. Absent on older audits. */
  questions: z.array(AuditQuestion).optional(),
  /** Every Gemini and Tavily call made for this audit (cost logging). */
  usage: z.array(UsageRecord).optional(),
  /** "Website coverage": does the company's own website answer each of this audit's questions? (lib/coverage.ts) */
  coverage: z.lazy(() => CoverageReport).optional(),
  /** "Can AI tools read your site?": plain checks of the company's own website (snapshots). */
  crawl: z.lazy(() => CrawlReport).optional(),
  /** Brand-name clarity check (deep audits): "What is {brand}?" and "What is {brand}, the {category}?" (lib/clarity.ts). */
  clarity: z.lazy(() => ClarityReport).optional(),
});
export type Audit = z.infer<typeof Audit>;

/** One answer to a brand-name clarity question, read by fixed rules (no extra AI call). */
export const ClarityAnswer = z.object({
  kind: z.enum(["plain", "category"]),
  question: z.string(),
  answer: z.string(),
  citations: z.array(z.object({ url: z.string(), title: z.string().optional() })).default([]),
  modelId: z.string().nullable().default(null),
  /** The answer describes this company (its website, or its category in the answer). */
  describesCompany: z.boolean(),
  /** Other products or companies whose names contain the brand name, e.g. "TallyPrime". */
  otherNames: z.array(z.string()).default([]),
  /** The answer says the name could mean several things, or asks which one is meant. */
  ambiguous: z.boolean(),
  /** The answer says it couldn't find the company. */
  notFound: z.boolean().default(false),
});
export type ClarityAnswer = z.infer<typeof ClarityAnswer>;

export const ClarityReport = z.object({
  checkedAt: Timestamp,
  mode: Mode,
  answers: z.array(ClarityAnswer),
  /** Potential brand-confusion risk, set once both answers are in. */
  risk: z.enum(["low", "medium", "high"]).nullable(),
});
export type ClarityReport = z.infer<typeof ClarityReport>;

/** Website coverage: how well the pages MarCo read answer one audit question. */
export const CoverageStatus = z.enum(["answered", "partly", "not_found", "conflicting"]);
export type CoverageStatus = z.infer<typeof CoverageStatus>;

export const CoveragePassage = z.object({ pageUrl: z.string(), quote: z.string().min(1) });
export type CoveragePassage = z.infer<typeof CoveragePassage>;

export const CoverageReport = z.object({
  checkedAt: Timestamp,
  mode: z.enum(["MOCK", "SIMULATION", "GEMINI_AUDIT"]),
  modelId: z.string().nullable(),
  /** The pages MarCo read (and checked). "Not found" means not found in these, not missing from the whole site. */
  pagesRead: z.array(z.string()),
  results: z.array(
    z.object({
      promptId: Id,
      question: z.string(),
      status: CoverageStatus,
      /** The passage that answers (or partly answers) the question, word for word from a page read. */
      passage: CoveragePassage.nullable(),
      /** What is missing, in plain words (partly answered), or null. */
      missing: z.string().max(300).nullable().default(null),
      /** The two (or more) passages that disagree (conflicting). */
      conflict: z.array(CoveragePassage).default([]),
      /** The action card made from this result, once the founder asked for one. */
      actionId: Id.nullable().default(null),
    }),
  ),
  /** Facts that differ across pages (e.g. two different prices), each with the passages, word for word. */
  conflicts: z.array(z.object({ topic: z.string().min(1).max(120), passages: z.array(CoveragePassage).min(2) })),
  /** Batches read so far (each saved when it succeeds, so "Try again" re-reads only the rest). */
  batchesDone: z.number().int().nonnegative(),
  batches: z.number().int().min(1),
});
export type CoverageReport = z.infer<typeof CoverageReport>;

/** One check result shown with an icon and a text label. */
export const CrawlStatus = z.enum(["allowed", "blocked", "partly_blocked", "present", "missing", "unknown"]);
export type CrawlStatus = z.infer<typeof CrawlStatus>;

/** Plain checks of whether AI tools can read the company's site. No AI involved (lib/crawl.ts). */
export const CrawlReport = z.object({
  checkedAt: Timestamp,
  /** The site's origin, e.g. "https://acme.com". */
  site: z.string(),
  robots: z.object({
    /** found: robots.txt was read; missing: there is none (nothing is blocked); unknown: it couldn't be read. */
    file: z.enum(["found", "missing", "unknown"]),
    crawlers: z.array(
      z.object({
        token: z.string(),
        status: CrawlStatus,
        /** Key page paths this crawler may not read (when partly blocked). */
        blockedPaths: z.array(z.string()).default([]),
      }),
    ),
  }),
  pages: z.array(
    z.object({
      url: z.string(),
      /** loads: 2xx; redirected: ended on another address; error: 4xx/5xx; unknown: couldn't be reached. */
      reach: z.enum(["loads", "redirected", "error", "unknown"]),
      httpStatus: z.number().int().nullable().default(null),
      finalUrl: z.string().nullable().default(null),
      /** Marked "noindex" in a meta tag or the X-Robots-Tag header. */
      noindex: z.boolean().default(false),
      /** Key text (or prices) only appears after scripts run: null when it couldn't be compared. */
      needsScripts: z.boolean().nullable().default(null),
      /** schema.org types found in JSON-LD, e.g. ["Organization", "FAQPage"]. */
      structuredTypes: z.array(z.string()).default([]),
      /** JSON-LD blocks that couldn't be read (invalid JSON). */
      structuredInvalid: z.number().int().nonnegative().default(0),
    }),
  ),
  sitemap: CrawlStatus,
  llmsTxt: CrawlStatus,
});
export type CrawlReport = z.infer<typeof CrawlReport>;

/**
 * What the AI (or mock data) read in one answer: which sentences are claims and
 * which fact each relates to. Evidence only; lib/classify.ts decides the labels.
 * Stored on each run so labels can be re-applied when facts change.
 */
export const AnswerAnalysis = z.object({
  claims: z.array(
    z.object({
      /** The AI's exact words (must appear in the answer). */
      excerpt: z.string().min(1),
      /** The fact this claim is about, if any. */
      factId: z.string().nullable(),
      /** supports = matches the fact; contradicts = conflicts with it; none = no fact to check against. */
      relation: z.enum(["supports", "contradicts", "none"]),
      /**
       * A ranking, recommendation or judgement ("Best free option", "Best for startups") rather than a
       * checkable statement (analysis v4). Never shown as a finding, unless it was linked to a fact.
       */
      opinion: z.boolean().optional(),
    }),
  ),
  /** Facts a good answer to THIS question would mention (for coverage gaps). */
  relevantFactIds: z.array(z.string()),
  /**
   * Facts the answer states or describes, rightly or wrongly, in any words (analysis v3).
   * A covered fact is never a coverage gap.
   */
  coveredFactIds: z.array(z.string()).optional(),
  /**
   * Passages describing a different product or company that shares or resembles the
   * company's name, presented as part of the answer (analysis v3). A mention that only
   * sets the other product aside ("if you meant X, let me know") isn't one.
   */
  namesakes: z.array(z.object({ name: z.string().min(1), excerpt: z.string().min(1) })).optional(),
  /** Products or companies the answer lists or recommends, in order (analysis v5). Each appears in the answer. */
  namedBrands: z.array(z.string().min(1)).optional(),
});
export type AnswerAnalysis = z.infer<typeof AnswerAnalysis>;

/** A citation exactly as the API returned it (not yet verified). */
export const RawCitation = z.object({
  url: z.string(),
  title: z.string().optional(),
});
export type RawCitation = z.infer<typeof RawCitation>;

export const AuditRunStatus = z.enum(["pending", "running", "completed", "failed"]);
export type AuditRunStatus = z.infer<typeof AuditRunStatus>;

export const AuditRun = z.object({
  id: Id,
  auditId: Id,
  promptId: Id,
  promptVersion: z.number().int().min(1),
  /** The exact question sent, with category/competitors filled in. */
  promptText: z.string().min(1),
  runNumber: z.number().int().min(1),
  /** Which mode produced this answer, so results are always labeled. */
  mode: RunMode,
  modelId: z.string().min(1),
  groundingSettings: z.record(z.string(), z.unknown()),
  generationSettings: z.record(z.string(), z.unknown()),
  timestamp: Timestamp,
  /** Full AI answer; null until the run completes. */
  answer: z.string().nullable(),
  /** Empty array = "citation evidence unavailable" (never means inaccurate). */
  rawCitations: z.array(RawCitation),
  status: AuditRunStatus,
  /** Plain-language error if status is "failed". Never replaced by invented results. */
  error: z.string().nullable().optional(),
  /** Gemini's usageMetadata for the answer call, exactly as returned. */
  usageMetadata: z.record(z.string(), z.unknown()).nullable().optional(),
  /** Raw grounding metadata exactly as the API returned it (Gemini audit mode). Never edited. */
  groundingMetadata: z.record(z.string(), z.unknown()).nullable().optional(),
  /** The analysis used to classify this answer, kept so labels can be re-applied when facts change. */
  analysis: AnswerAnalysis.optional(),
});
export type AuditRun = z.infer<typeof AuditRun>;

// ---------------------------------------------------------------------------
// claims and gaps (classification)
// ---------------------------------------------------------------------------

export const Claim = z.object({
  id: Id,
  auditRunId: Id,
  /** The AI's exact words. */
  answerExcerpt: z.string().min(1),
  label: ClaimLabel,
  /** True before facts are confirmed: shown as "Potential ...". */
  potential: z.boolean(),
  matchedFactId: Id.nullable(),
  matchedFactVersion: z.number().int().min(1).nullable(),
  /** A source verified as supporting/contradicting the claim (separate from raw citations). */
  verifiedSourceUrl: HttpUrl.nullable(),
  /** The reading said this contradicts a fact, but the numbers match: a person should check it. */
  needsVerification: z.boolean().optional(),
  /** Partly accurate claims: the fact the matching part agrees with (matchedFactId is the one it contradicts). */
  supportingFactId: Id.nullable().optional(),
});
export type Claim = z.infer<typeof Claim>;

export const Gap = z.object({
  id: Id,
  auditRunId: Id,
  type: GapType,
  /** Visibility gap: the brand name. Coverage gap: the missing fact, in words. */
  expected: z.string().min(1),
  /** Coverage gaps: the fact that was missing. */
  expectedFactId: Id.nullable(),
  potential: z.boolean(),
});
export type Gap = z.infer<typeof Gap>;

// ---------------------------------------------------------------------------
// issues, actions, drafts (diagnosis -> correction)
// ---------------------------------------------------------------------------

export const Issue = z.object({
  id: Id,
  auditId: Id,
  /** What finding type this issue groups (claims of one label, or gaps of one type). */
  kind: FindingKind,
  /** "Observed issue" in plain words, e.g. "AI says your free plan covers 10 users". */
  observedIssue: z.string().min(1),
  claimIds: z.array(Id),
  gapIds: z.array(Id),
  evidenceExcerpt: z.string().min(1),
  /** Buyer relevance, 1 (low) to 3 (high). */
  relevance: Score1to3,
  /** Business impact, 1 (low) to 3 (high). */
  impact: Score1to3,
  evidenceStrength: EvidenceStrength,
  rejectedByUser: z.boolean(),
  /** Why the customer said "This isn't right" (optional). */
  rejectionReason: z.string().max(500).optional(),
  /** Made from a website coverage result (not from AI answers), with that result's status. */
  source: z.enum(["ai_answers", "website_coverage"]).optional(),
  coverageStatus: CoverageStatus.optional(),
});
export type Issue = z.infer<typeof Issue>;

/** Does the website already state the fact clearly? */
/** not_applicable: the issue isn't about one of your facts (e.g. you weren't mentioned at all). */
export const ContentCheckResult = z.enum(["stated_clearly", "stated_unclearly", "not_stated", "not_applicable"]);
export type ContentCheckResult = z.infer<typeof ContentCheckResult>;

/** "No correction recommended" and "Further investigation needed" are valid outcomes. */
export const ActionOutcome = z.enum(["correction", "no_correction", "investigate"]);
export type ActionOutcome = z.infer<typeof ActionOutcome>;

export const Action = z.object({
  id: Id,
  issueId: Id,
  contentCheckResult: ContentCheckResult,
  /** Where the fix should go, e.g. "Pricing page", "Integrations FAQ". */
  destination: z.string().min(1),
  outcome: ActionOutcome,
  /** What the content check found, in plain words (e.g. which page states the fact). */
  contentCheckNote: z.string().optional(),
  /** Where the drafted text goes on the customer's own site (corrections only), e.g. "Pricing page". */
  draftDestination: z.string().optional(),
  /** The recommendation in plain words (or the no-action explanation). */
  recommendedAction: z.string().min(1),
  reason: z.string().min(1),
  status: ActionStatus,
  /** True once this correction's draft has used the account's free draft allowance. */
  draftCounted: z.boolean().optional(),
  /** Visibility gaps: the third-party websites the AI cited most for the question (top 5). */
  citedListings: z.array(z.object({ domain: z.string().min(1), href: z.string().nullable(), answers: z.number().int().min(1) })).optional(),
});
export type Action = z.infer<typeof Action>;

/** Every drafted claim must link to a confirmed fact or a source. */
export const ClaimCheck = z.object({
  claimText: z.string().min(1),
  factId: Id.nullable(),
  /** Every fact the claim relies on, when more than one (a lead-in and its bullets). factId is the first. */
  factIds: z.array(Id).optional(),
  sourceUrl: HttpUrl.nullable(),
  supported: z.boolean(),
  /** Based on a fact the founder added without a source: needs their explicit confirmation. */
  needsAcknowledgement: z.boolean().optional(),
  /** The founder ticked "I confirm this myself (no public source)". */
  confirmedByYou: z.boolean().optional(),
});
export type ClaimCheck = z.infer<typeof ClaimCheck>;

export const Draft = z.object({
  id: Id,
  actionId: Id,
  revisionNumber: z.number().int().min(1),
  text: z.string(),
  claimChecks: z.array(ClaimCheck),
  approvedAt: Timestamp.nullable(),
  exportedAt: Timestamp.nullable(),
  /** Set only when the customer confirms they published it. */
  publishedAt: Timestamp.nullable(),
  /** How the first revision was written: by Gemini from the linked facts, or by the fixed template. */
  writtenBy: z.enum(["ai", "template"]).optional(),
  /** The first revision was written following the company's brand rules (tone and wording only). */
  brandVoiced: z.boolean().optional(),
  /** Correction format (lib/draft-formats.ts); absent = "page_section". */
  format: z.enum(["page_section", "faq", "listing_request"]).optional(),
});
export type Draft = z.infer<typeof Draft>;

/** Approval is blocked unless every drafted claim is supported. */
export function canApproveDraft(draft: Pick<Draft, "claimChecks">): boolean {
  return draft.claimChecks.every((c) => c.supported && (c.factId !== null || c.sourceUrl !== null));
}

// ---------------------------------------------------------------------------
// Snapshot pipeline (website reading and progress)
// ---------------------------------------------------------------------------

/** One page of the company's website, as text. Treated as data, never as instructions. */
export const ExtractedPage = z.object({
  url: HttpUrl,
  title: z.string(),
  content: z.string(),
});
export type ExtractedPage = z.infer<typeof ExtractedPage>;

export const SNAPSHOT_STEPS = ["reading", "crawl", "facts", "asking", "classifying", "diagnosing", "clarity", "done"] as const;
export const SnapshotStep = z.enum(SNAPSHOT_STEPS);
export type SnapshotStep = z.infer<typeof SnapshotStep>;

/** Saved after every step, so a snapshot can resume after an error or a reload. */
export const SnapshotProgress = z.object({
  auditId: Id,
  step: SnapshotStep,
  /** Index of the next answer to get (asking) or classify (classifying). */
  index: z.number().int().min(0),
  /** Total answers in this audit: 5 for a snapshot, 15 for a deep audit (5 questions x 3 runs). */
  totalQuestions: z.number().int().min(1),
  /** "waiting": paused for a rate limit; the browser calls the step again after waitSeconds. */
  status: z.enum(["running", "waiting", "failed", "done"]),
  /** When status is "waiting": when to call the step again (ISO time). */
  retryAt: Timestamp.nullable().optional(),
  /** Rate-limit waits in a row, so an endless wait becomes a clear error instead. */
  waits: z.number().int().nonnegative().optional(),
  /** Why the step is waiting: Gemini's rate limit, or a slow answer that will be retried. */
  waitReason: z.enum(["rate_limit", "time_budget"]).nullable().optional(),
  /** Plain-language error shown with a "Try again" button. */
  error: z.string().nullable(),
  /** Machine-readable reason for some errors, e.g. to offer "Run as simulation instead". */
  errorCode: z.enum(["grounding_unavailable", "thin_site"]).nullable().optional(),
  /** Failed attempts on the current step (used to retry safely). */
  attempts: z.number().int().min(0),
  updatedAt: Timestamp,
});
export type SnapshotProgress = z.infer<typeof SnapshotProgress>;

// ---------------------------------------------------------------------------
// share_links and account usage
// ---------------------------------------------------------------------------

/** A "Share this snapshot" link. `id` is the SHA-256 of the secret token in the link. */
export const ShareLink = z.object({
  id: Id,
  brandId: Id,
  auditId: Id,
  ownerId: Id,
  createdAt: Timestamp,
  expiresAt: Timestamp,
  revokedAt: Timestamp.nullable(),
});
export type ShareLink = z.infer<typeof ShareLink>;

/** Free-account allowances used so far. */
export const AccountUsage = z.object({
  deepAudits: z.number().int().nonnegative(),
  drafts: z.number().int().nonnegative(),
  reaudits: z.number().int().nonnegative(),
});
export type AccountUsage = z.infer<typeof AccountUsage>;
export type Allowance = keyof AccountUsage;

// ---------------------------------------------------------------------------
// finding_feedback ("Is this finding right? Yes / No")
// ---------------------------------------------------------------------------

export const FEEDBACK_REASONS = ["wrong_fact", "wrong_label", "not_relevant", "other"] as const;
export const FeedbackReason = z.enum(FEEDBACK_REASONS);
export type FeedbackReason = z.infer<typeof FeedbackReason>;

export const FindingFeedback = z.object({
  id: Id,
  ownerId: Id,
  brandId: Id,
  auditId: Id,
  /** A claim or gap id (snapshot findings) or an issue id (deep audits). */
  findingId: Id,
  findingType: z.enum(["finding", "issue"]),
  label: FindingKind,
  potential: z.boolean(),
  verdict: z.enum(["yes", "no"]),
  reason: FeedbackReason.nullable(),
  note: z.string().max(500).nullable(),
  modelId: z.string().nullable(),
  promptId: z.string().nullable(),
  promptVersion: z.number().int().nullable(),
  /** Which version of the answer-reading prompt produced the evidence. */
  analysisPromptVersion: z.string().nullable(),
  createdAt: Timestamp,
});
export type FindingFeedback = z.infer<typeof FindingFeedback>;

// ---------------------------------------------------------------------------
// events (funnel) and waitlist
// ---------------------------------------------------------------------------

export const EVENT_NAMES = [
  "landing_viewed",
  "snapshot_started",
  "snapshot_completed",
  "share_link_created",
  "signup",
  "facts_confirmed",
  "deep_audit_started",
  "deep_audit_completed",
  "action_card_opened",
  "draft_generated",
  "draft_approved",
  "exported",
  "marked_published",
  "reaudit_run",
  "pricing_viewed",
  "waitlist_joined",
] as const;
export const EventName = z.enum(EVENT_NAMES);
export type EventName = z.infer<typeof EventName>;

/** Event properties: never personal data (no emails, URLs or company names). */
export const EventProps = z.record(z.string(), z.union([z.string().max(40), z.number(), z.boolean()]));
export type EventProps = z.infer<typeof EventProps>;

export const MarcoEvent = z.object({
  name: EventName,
  userId: Id.nullable(),
  props: EventProps,
  createdAt: Timestamp,
});
export type MarcoEvent = z.infer<typeof MarcoEvent>;

export const WaitlistEntry = z.object({
  email: z.string().email().max(254),
  plan: z.enum(["starter", "growth"]),
  priceSeen: z.number().int().positive(),
  userId: Id.nullable(),
  createdAt: Timestamp,
});
export type WaitlistEntry = z.infer<typeof WaitlistEntry>;
