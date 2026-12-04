/**
 * Cost summary for one audit, from the usage records saved with it.
 * Estimates at paid rates (lib/pricing-rates.ts); a free-tier key costs $0.
 */
import type { UsageRecord } from "@/lib/types";

export type CostLine = {
  purpose: UsageRecord["purpose"];
  provider: UsageRecord["provider"];
  calls: number;
  inputTokens: number;
  outputTokens: number;
  searchQueries: number;
  credits: number;
  /** Sum of the calls whose rate is known. */
  estCostUsd: number;
  /** Calls whose model rate is unknown (not included in the cost). */
  unknownRateCalls: number;
};

export type CostSummary = {
  lines: CostLine[];
  totalUsd: number;
  geminiCalls: number;
  tavilyCredits: number;
  unknownRateCalls: number;
  models: string[];
  creditsEstimated: boolean;
};

export const PURPOSE_LABELS: Record<UsageRecord["purpose"], string> = {
  answer: "AI answers to buyer questions",
  facts: "Reading facts from the website",
  analysis: "Reading the AI answers",
  content_check: "Checking the website for each fact",
  site_map: "Finding the website's pages",
  page_read: "Reading website pages",
  web_search: "Web search (simulation)",
  draft: "Writing correction drafts",
  coverage: "Checking website coverage",
  clarity: "Brand-name clarity check",
  other: "Other",
};

export function summarizeCosts(usage: UsageRecord[] = []): CostSummary {
  const byKey = new Map<string, CostLine>();
  for (const u of usage) {
    const key = `${u.provider}:${u.purpose}`;
    const line =
      byKey.get(key) ??
      ({ purpose: u.purpose, provider: u.provider, calls: 0, inputTokens: 0, outputTokens: 0, searchQueries: 0, credits: 0, estCostUsd: 0, unknownRateCalls: 0 } satisfies CostLine);
    line.calls += 1;
    line.inputTokens += u.inputTokens;
    line.outputTokens += u.outputTokens;
    line.searchQueries += u.searchQueries;
    line.credits += u.credits;
    if (u.estCostUsd === null) line.unknownRateCalls += 1;
    else line.estCostUsd += u.estCostUsd;
    byKey.set(key, line);
  }
  const lines = [...byKey.values()];
  return {
    lines,
    totalUsd: lines.reduce((s, l) => s + l.estCostUsd, 0),
    geminiCalls: usage.filter((u) => u.provider === "gemini").length,
    tavilyCredits: usage.reduce((s, u) => s + u.credits, 0),
    unknownRateCalls: lines.reduce((s, l) => s + l.unknownRateCalls, 0),
    models: [...new Set(usage.flatMap((u) => (u.model ? [u.model] : [])))],
    creditsEstimated: usage.some((u) => u.creditsEstimated),
  };
}

/** "$0.0123", or "under $0.0001" for tiny amounts. */
export function formatUsd(n: number): string {
  if (n === 0) return "$0";
  if (n < 0.0001) return "under $0.0001";
  return `$${n.toFixed(n < 0.1 ? 4 : 2)}`;
}
