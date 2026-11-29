/**
 * Paid-tier rates used to ESTIMATE what each audit would cost on a billed key.
 * On a free-tier key the actual charge is $0; these are for planning only.
 *
 * RECHECK THESE RATES on the provider pages before relying on them:
 *   Gemini: https://ai.google.dev/gemini-api/docs/pricing
 *   Tavily: https://docs.tavily.com/documentation/api-credits
 * Last checked: 2026-11-29.
 *
 * A model missing here (or with null rates) shows as "rate unknown": MarCo
 * never guesses a price.
 */

export type ModelRate = {
  /** USD per 1 million input tokens. */
  inputPerMillion: number | null;
  /** USD per 1 million output tokens (including thinking tokens). */
  outputPerMillion: number | null;
};

export const GEMINI_RATES: Record<string, ModelRate> = {
  // Published Nov 2026 (standard paid tier).
  "gemini-3.5-flash": { inputPerMillion: 1.5, outputPerMillion: 9.0 },
  // Not found on the pricing page when last checked: fill in from the provider page.
  "gemini-4-hydrogen": { inputPerMillion: null, outputPerMillion: null },
  "gemini-3.5-flash-lite": { inputPerMillion: null, outputPerMillion: null },
};

/**
 * Grounding with Google Search: USD per search query Gemini runs.
 * $14 per 1,000 queries after a monthly free allowance (5,000 queries when last
 * checked). The estimate ignores the free allowance, so it is an upper bound.
 */
export const GROUNDING_PER_SEARCH_QUERY = 14 / 1000;

/** Tavily pay-as-you-go: USD per credit (1,000 free credits a month on the free plan). */
export const TAVILY_PER_CREDIT = 0.008;

/** Tavily credit rules, used only when Tavily's reply doesn't say how many credits it used. */
export const TAVILY_CREDIT_RULES = {
  /** Basic extract: 1 credit per 5 successful URLs. */
  extractUrlsPerCredit: 5,
  /** Map: 1 credit per 10 pages mapped. */
  mapPagesPerCredit: 10,
  /** Basic search: 1 credit per request. */
  searchPerRequest: 1,
};

/** The rate for a model id, matching "gemini-3.5-flash-001" to "gemini-3.5-flash" (longest prefix wins). */
export function rateFor(model: string | null | undefined): ModelRate | null {
  if (!model) return null;
  const id = model.replace(/^models\//, "");
  const key = Object.keys(GEMINI_RATES)
    .filter((k) => id === k || id.startsWith(`${k}-`))
    .sort((a, b) => b.length - a.length)[0];
  return key ? GEMINI_RATES[key] : null;
}

/** Estimated USD cost of one Gemini call, or null if the model's rate is unknown. */
export function geminiCost(model: string | null, inputTokens: number, outputTokens: number, searchQueries: number): number | null {
  const rate = rateFor(model);
  if (!rate || rate.inputPerMillion === null || rate.outputPerMillion === null) return null;
  return (inputTokens * rate.inputPerMillion + outputTokens * rate.outputPerMillion) / 1_000_000 + searchQueries * GROUNDING_PER_SEARCH_QUERY;
}

export function tavilyCost(credits: number): number {
  return credits * TAVILY_PER_CREDIT;
}
