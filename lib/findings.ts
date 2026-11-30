/**
 * Single source of truth for finding labels: text, icon and color.
 * Used by FindingBadge everywhere, so a label looks the same on every screen.
 * Color is never the only signal: every badge has an icon AND a text label.
 */
import { CircleCheck, CircleQuestionMark, EyeOff, Puzzle, Shuffle, TriangleAlert, type LucideIcon } from "lucide-react";
import { FOCUS_AREA_LABELS, type ActionOutcome, type ClaimLabel, type ContentCheckResult, type EvidenceStrength, type FactType, type FindingKind, type FocusArea, type GapType } from "@/lib/types";

type FindingStyle = {
  /** Label once facts are confirmed. */
  label: string;
  /** Label before facts are confirmed (free snapshot). */
  potentialLabel: string;
  icon: LucideIcon;
  /** Tailwind classes; text/background pairs meet WCAG AA contrast. */
  className: string;
  /** One-line plain-English meaning, for legends and tooltips. */
  meaning: string;
  /** Tinted card surface for this finding type (background + border). Always paired with the badge. */
  surface: string;
  /** Coloured left edge (border colour) for cards and stat tiles. */
  edge: string;
  /** Small coloured dot (decoration only). */
  dot: string;
  /** The finding's icon colour where the icon stands alone with its text label (overview rows). */
  iconTone: string;
};

export const FINDING_STYLES: Record<FindingKind, FindingStyle> = {
  accurate: {
    label: "Accurate",
    potentialLabel: "Potentially accurate",
    icon: CircleCheck,
    className: "bg-green-50 text-green-800 border-green-200",
    meaning: "The AI's claim matches a fact about your company.",
    surface: "bg-emerald-50/70 border-emerald-200",
    edge: "border-l-emerald-500",
    dot: "bg-emerald-500",
    iconTone: "text-emerald-600",
  },
  inaccurate: {
    label: "Inaccurate",
    potentialLabel: "Potential inaccuracy",
    icon: TriangleAlert,
    className: "bg-red-50 text-red-800 border-red-200",
    meaning: "The AI's claim contradicts a confirmed fact.",
    surface: "bg-rose-50/70 border-rose-200",
    edge: "border-l-rose-500",
    dot: "bg-rose-500",
    iconTone: "text-rose-600",
  },
  unverifiable: {
    label: "Unverifiable",
    // "Unverifiable" is already a hedged label, so it reads the same in both states.
    potentialLabel: "Unverifiable",
    icon: CircleQuestionMark,
    className: "bg-amber-50 text-amber-900 border-amber-200",
    meaning: "The AI made a claim we can't check against your facts.",
    surface: "bg-amber-50/70 border-amber-200",
    edge: "border-l-amber-500",
    dot: "bg-amber-500",
    iconTone: "text-amber-600",
  },
  visibility_gap: {
    label: "Visibility gap",
    potentialLabel: "Potential visibility gap",
    icon: EyeOff,
    className: "bg-blue-50 text-blue-800 border-blue-200",
    meaning: "Your brand wasn't included in the answer. A missing mention, not an error.",
    surface: "bg-blue-50/70 border-blue-200",
    edge: "border-l-blue-500",
    dot: "bg-blue-500",
    iconTone: "text-blue-600",
  },
  coverage_gap: {
    label: "Coverage gap",
    potentialLabel: "Potential coverage gap",
    icon: Puzzle,
    className: "bg-violet-50 text-violet-800 border-violet-200",
    meaning: "A relevant fact about you was left out. A missing detail, not an error.",
    surface: "bg-violet-50/70 border-violet-200",
    edge: "border-l-violet-500",
    dot: "bg-violet-500",
    iconTone: "text-violet-600",
  },
  brand_confusion: {
    label: "Brand confusion",
    // MarCo's reading of which product an answer describes is never certain, so it always reads "potential".
    potentialLabel: "Potential brand confusion",
    icon: Shuffle,
    className: "bg-orange-50 text-orange-900 border-orange-200",
    meaning: "The answer describes a different product or company with the same name. Not an error about you.",
    surface: "bg-orange-50/70 border-orange-200",
    edge: "border-l-orange-500",
    dot: "bg-orange-500",
    iconTone: "text-orange-600",
  },
};

export function findingLabel(kind: FindingKind, potential: boolean): string {
  const style = FINDING_STYLES[kind];
  return potential ? style.potentialLabel : style.label;
}

export function findingKindForClaim(label: ClaimLabel): FindingKind {
  return label;
}

export function findingKindForGap(type: GapType): FindingKind {
  return type === "visibility" ? "visibility_gap" : "coverage_gap";
}

/** Plain-language names for action outcomes. */
export const OUTCOME_LABELS: Record<ActionOutcome, string> = {
  correction: "Correction recommended",
  investigate: "Further investigation needed",
  no_correction: "No correction recommended",
};

export const CONTENT_CHECK_LABELS: Record<ContentCheckResult, string> = {
  stated_clearly: "Your website already states this clearly",
  stated_unclearly: "Your website mentions this, but not clearly",
  not_stated: "Your website doesn't state this",
  not_applicable: "Not about one of your facts",
};

export const STRENGTH_LABELS: Record<EvidenceStrength, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
};

/** Every fact belongs to one of the six focus areas. */
export const FACT_TYPE_FOCUS: Record<FactType, FocusArea> = {
  product_feature: "product_features",
  pricing: "pricing_plans",
  integration: "integrations",
  competitor_positioning: "comparisons_alternatives",
  use_case: "use_cases_customers",
  customer: "use_cases_customers",
  company: "company_credibility",
  other: "product_features",
};

/** Fact labels use the focus area names (e.g. "Pricing and plans"). */
export const FACT_TYPE_LABELS: Record<FactType, string> = Object.fromEntries(
  Object.entries(FACT_TYPE_FOCUS).map(([type, area]) => [type, FOCUS_AREA_LABELS[area]]),
) as Record<FactType, string>;

/** One line per focus area, shown on the focus area picker. */
export const FOCUS_AREA_DESCRIPTIONS: Record<FocusArea, string> = {
  product_features: "What AI says your product does.",
  pricing_plans: "Plans, prices and free tiers, and whether you show up when buyers compare costs.",
  integrations: "Which tools AI says you connect with.",
  comparisons_alternatives: "Whether you're named next to competitors and as an alternative.",
  use_cases_customers: "Who AI says you're for, and which customers it mentions.",
  company_credibility: "Your founding story, location and track record.",
};
