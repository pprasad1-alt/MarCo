import { buildSummary } from "@/lib/summary";
import type { SnapshotResults } from "@/lib/results";

/** A small results object with a missed mention, one potential conflict and one gap, summarised for a share link. */
export function summaryForShare(company: string): string[] {
  const finding = (kind: string) => ({ id: kind, kind, potential: true }) as never;
  const results = {
    scorecard: [],
    competitors: [
      { name: "Asana", count: 2, total: 3, isBrand: false },
      { name: company, count: 1, total: 3, isBrand: true },
    ],
    topFindings: [],
    answers: [{ findings: [finding("inaccurate"), finding("coverage_gap")] }],
    counts: {},
  } as unknown as SnapshotResults;
  return buildSummary(results, { assistant: "Gemini", confirmed: false, company }).sentences;
}
