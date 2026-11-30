/**
 * The colour of a scorecard tile's left edge, from the metric's own result.
 * Display only: it never changes a count, and the tile always shows the count and rate
 * as text, so colour is never the only signal.
 */
import type { FindingKind } from "@/lib/types";

export type MetricTone = FindingKind | "neutral";

export function metricTone(id: string, count: number, total: number): MetricTone {
  if (total === 0) return "neutral";
  switch (id) {
    case "unaided-mention":
      return count === total ? "accurate" : "visibility_gap";
    case "verified-accuracy":
      return count === total ? "accurate" : "inaccurate";
    case "unsupported-claims":
      return count === 0 ? "accurate" : "unverifiable";
    case "coverage-gaps":
      return count === 0 ? "accurate" : "coverage_gap";
    default:
      // Citation rates: none listed is "citation evidence unavailable", never a problem colour.
      return count === total ? "accurate" : "neutral";
  }
}
