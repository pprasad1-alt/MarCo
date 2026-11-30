/**
 * Which reports show full answers and claim checks (Part 4 gating).
 *
 * A snapshot shows them once its facts have been confirmed. Before that it shows the
 * questions with a short preview of each answer. Share links always show the gated
 * version; public samples (and the manually collected sample reports) stay fully open.
 */
import type { Brand } from "@/lib/types";

export function snapshotAnswersGated(brand: Pick<Brand, "factsReviewedAt" | "visibility">): boolean {
  return !brand.factsReviewedAt && brand.visibility !== "public";
}

/** Share links never show full answers or claim checks. */
export const SHARE_LINKS_GATED = true;

export const SHARE_GATED_MESSAGE =
  "Full answers and claim checks are visible only to the company that ran this snapshot, after it confirms its facts.";
