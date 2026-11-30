/**
 * "Add a missing fact": a fact the founder adds on Confirm facts. It is confirmed by
 * them, used to check AI answers, never shown on share links, and needs a source or
 * their explicit confirmation before a draft can rely on it.
 */
import { z } from "zod";
import { validateUrl } from "@/lib/url";
import { FocusArea, type Fact, type FactType } from "@/lib/types";

export const FOCUS_FACT_TYPE: Record<FocusArea, FactType> = {
  product_features: "product_feature",
  pricing_plans: "pricing",
  integrations: "integration",
  comparisons_alternatives: "competitor_positioning",
  use_cases_customers: "use_case",
  company_credibility: "company",
};

export const NewFact = z.object({
  value: z.string().trim().min(3, "Write the fact in a few words.").max(300, "Keep the fact under 300 characters."),
  focusArea: FocusArea,
  sourceUrl: z.string().trim().max(2048).optional(),
});
export type NewFact = z.infer<typeof NewFact>;

export function founderFact(brandId: string, existing: Fact[], input: NewFact, at: string): { ok: true; fact: Fact } | { ok: false; error: string } {
  let sourceUrl: string | null = null;
  if (input.sourceUrl) {
    const checked = validateUrl(input.sourceUrl);
    if (!checked.ok) return { ok: false, error: `Source link: ${checked.error}` };
    sourceUrl = checked.url;
  }
  if (existing.some((f) => !f.rejected && f.value.trim().toLowerCase() === input.value.toLowerCase())) {
    return { ok: false, error: "That fact is already on the list." };
  }
  const n = existing.filter((f) => f.addedByFounder).length + 1;
  return {
    ok: true,
    fact: {
      id: `${brandId}-u${n}-${Date.parse(at).toString(36)}`,
      brandId,
      factType: FOCUS_FACT_TYPE[input.focusArea],
      value: input.value.replace(/\.$/, ""),
      sourceUrl,
      confirmed: true,
      version: 1,
      confirmedAt: at,
      addedByFounder: true,
    },
  };
}
