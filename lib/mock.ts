/**
 * Mock-mode fixture data (fixtures/flowops.json), validated on load.
 * Only used when lib/mode.ts reports MOCK. Real code paths return the same types.
 */
import { z } from "zod";
import raw from "@/fixtures/flowops.json";
import { AnswerAnalysis } from "@/lib/classify";
import { DEEP_PROMPT_IDS_V2 } from "@/lib/prompts";
import { ContentCheckResult, ExtractedFact, ExtractedPage, FOCUS_AREAS, RawCitation, type FocusArea } from "@/lib/types";

const MockAnswer = z.object({
  answer: z.string(),
  citations: z.array(RawCitation),
  analysis: AnswerAnalysis,
});
export type MockAnswer = z.infer<typeof MockAnswer>;

const Fixture = z.object({
  brand: z.object({
    name: z.string(),
    url: z.url(),
    category: z.string(),
    buyer: z.string(),
    useCases: z.array(z.string()),
    competitors: z.array(z.string()),
  }),
  pages: z.array(ExtractedPage),
  facts: z.array(ExtractedFact.extend({ id: z.string() })),
  /** Mock result of "does the website already state this fact clearly?", by fact key. Default: stated clearly. */
  contentChecks: z.record(z.string(), z.object({ result: ContentCheckResult, note: z.string() })),
  /** One answer, or several that runs 1, 2, 3 use in turn (AI answers vary between runs). */
  answers: z.record(z.string(), z.union([MockAnswer, z.array(MockAnswer).min(1)])),
  /** Answers used by re-audits; questions not listed reuse `answers`. */
  reauditAnswers: z.record(z.string(), z.union([MockAnswer, z.array(MockAnswer).min(1)])).default({}),
  /** Model id recorded for mock re-audits (differs from the baseline to show the comparability warning). */
  reauditModelId: z.string().default("mock-fixture"),
});
export type Fixture = z.infer<typeof Fixture>;

export const MOCK_FIXTURE: Fixture = Fixture.parse(raw);

/**
 * Version 2 questions answered by the fixture's existing (version 1) answers.
 * The FlowOps profile fills the v2 slots so the wording matches closely.
 */
export const MOCK_ANSWER_ALIASES: Record<string, string> = {
  "v2-pf-d-best": "pf-discovery-best-tools",
  "v2-pf-f-main": "pf-fact-main-features",
  "v2-uc-d-usecase": "uc-discovery-team-size",
  "v2-uc-d-buyer": "uc-discovery-growing",
  "v2-uc-f-who": "uc-fact-who-uses",
  "v2-uc-f-fit": "uc-fact-fit",
  "v2-uc-f-customers": "uc-fact-customers",
  "v2-cmp-d-alternatives": "cmp-discovery-alternatives",
  "v2-cmp-d-head-to-head": "cmp-discovery-head-to-head",
  "v2-pp-d-free": "pp-discovery-free-plans",
  "v2-pp-d-affordable": "pp-discovery-affordable",
  "v2-pp-d-per-user": "pp-discovery-per-user",
  "v2-pp-f-cost": "pp-fact-cost",
  "v2-pp-f-plan": "pp-fact-paid-plan",
  "v2-int-f-integration": "int-fact-integrations",
  "v2-int-d-best": "int-discovery-engineering",
  "v2-co-f-founded": "co-fact-founded",
};

/** The mock answer for a question on a given run (1-based). Re-audits may use different answers. */
export function mockAnswerFor(id: string, runNumber = 1, reaudit = false): MockAnswer | undefined {
  const promptId = MOCK_ANSWER_ALIASES[id] ?? id;
  const entry = (reaudit && MOCK_FIXTURE.reauditAnswers[promptId]) || MOCK_FIXTURE.answers[promptId];
  if (!entry) return undefined;
  const list = Array.isArray(entry) ? entry : [entry];
  return list[(runNumber - 1) % list.length];
}

/** Focus areas with complete mock data for a deep audit. */
export const MOCK_DEEP_AREAS: FocusArea[] = FOCUS_AREAS.filter((area) =>
  DEEP_PROMPT_IDS_V2[area].every((id) => mockAnswerFor(id) !== undefined),
);

/**
 * Demo helper for the error state: in mock mode, a URL on this host fails the
 * first time question 4 is asked, so "Try again" can be shown working.
 */
export const MOCK_ERROR_HOST = "mock-error.example.com";

/** Simulated wait so the progress screen is visible in mock mode (0 in tests). */
export function mockDelay(ms = 450): Promise<void> {
  if (process.env.NODE_ENV === "test" || process.env.VITEST) return Promise.resolve();
  return new Promise((r) => setTimeout(r, ms));
}
