/**
 * Single source of truth for finding labels: text, icon and color.
 * Used by FindingBadge everywhere, so a label looks the same on every screen.
 * Color is never the only signal: every badge has an icon AND a text label.
 */
import { CircleCheck, CircleQuestionMark, Contrast, EyeOff, Puzzle, Shuffle, TriangleAlert, type LucideIcon } from "lucide-react";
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
  /** Card surface: white with a slate border (colour lives on the thin left edge and the badge). */
  surface: string;
  /** Coloured left edge (border colour) for cards and stat tiles. */
  edge: string;
  /** Small coloured dot (decoration only). */
  dot: string;
  /** The finding's icon colour where the icon stands alone with its text label (overview rows). */
  iconTone: string;
};

/**
 * Plain labels (no "potential" on any badge). Before facts are confirmed, reports carry one note at the top
 * instead: "Checked against facts on {company}'s website, not yet confirmed by {company}."
 */
export const FINDING_STYLES: Record<FindingKind, FindingStyle> = {
  accurate: {
    label: "Accurate",
    potentialLabel: "Accurate",
    icon: CircleCheck,
    className: "bg-green-50 text-green-700 border-green-600/20",
    meaning: "The AI's claim matches a fact.",
    surface: "bg-white border-slate-200",
    edge: "border-l-emerald-500",
    dot: "bg-emerald-500",
    iconTone: "text-emerald-600",
  },
  partly_accurate: {
    label: "Partly accurate",
    potentialLabel: "Partly accurate",
    icon: Contrast,
    className: "bg-amber-50 text-amber-800 border-amber-600/20",
    meaning: "Part of the sentence matches a fact and part contradicts one.",
    surface: "bg-white border-slate-200",
    edge: "border-l-amber-500",
    dot: "bg-amber-500",
    iconTone: "text-amber-600",
  },
  inaccurate: {
    label: "Inaccurate",
    potentialLabel: "Inaccurate",
    icon: TriangleAlert,
    className: "bg-red-50 text-red-700 border-red-600/20",
    meaning: "The AI's claim contradicts a fact.",
    surface: "bg-white border-slate-200",
    edge: "border-l-rose-500",
    dot: "bg-rose-500",
    iconTone: "text-rose-600",
  },
  unverifiable: {
    label: "Couldn't check",
    potentialLabel: "Couldn't check",
    icon: CircleQuestionMark,
    className: "bg-slate-50 text-slate-700 border-slate-600/20",
    meaning: "No fact covers this claim, so it couldn't be checked. Not an error.",
    surface: "bg-white border-slate-200",
    edge: "border-l-slate-400",
    dot: "bg-slate-400",
    iconTone: "text-slate-600",
  },
  visibility_gap: {
    label: "Not mentioned",
    potentialLabel: "Not mentioned",
    icon: EyeOff,
    className: "bg-blue-50 text-blue-700 border-blue-600/20",
    meaning: "The brand wasn't included in the answer. A missing mention, not an error.",
    surface: "bg-white border-slate-200",
    edge: "border-l-blue-500",
    dot: "bg-blue-500",
    iconTone: "text-blue-600",
  },
  coverage_gap: {
    label: "Left something out",
    potentialLabel: "Left something out",
    icon: Puzzle,
    className: "bg-violet-50 text-violet-700 border-violet-600/20",
    meaning: "A relevant fact was left out. A missing detail, not an error.",
    surface: "bg-white border-slate-200",
    edge: "border-l-violet-500",
    dot: "bg-violet-500",
    iconTone: "text-violet-600",
  },
  brand_confusion: {
    label: "Mixed up with another brand",
    potentialLabel: "Mixed up with another brand",
    icon: Shuffle,
    className: "bg-orange-50 text-orange-800 border-orange-600/20",
    meaning: "The answer describes a different product or company with the same name. Not an error about the company.",
    surface: "bg-white border-slate-200",
    edge: "border-l-orange-500",
    dot: "bg-orange-500",
    iconTone: "text-orange-600",
  },
};

/** The note that goes with "Accurate": what it was checked against. */
export function accurateNote(company: string, confirmed: boolean): string {
  return confirmed ? `Matches ${company}'s confirmed facts` : `Matches ${company}'s website`;
}

/** The one note at the top of a report whose facts aren't confirmed yet. */
export function unconfirmedNote(company: string): string {
  return `Checked against facts on ${company}'s website, not yet confirmed by ${company}.`;
}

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

/** The same results in the third person, for public pages (the sample, share links). */
export function contentCheckLabel(result: ContentCheckResult, company: string): string {
  return {
    stated_clearly: `${company}'s website already states this clearly`,
    stated_unclearly: `${company}'s website mentions this, but not clearly`,
    not_stated: `${company}'s website doesn't state this`,
    not_applicable: `Not about one of ${company}'s facts`,
  }[result];
}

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

/** Where a fact came from, short: "tally.so/features" (host and path, no "www." or trailing slash). */
export function factSourceLabel(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/+$/, "");
    return `${u.hostname.replace(/^www\./, "")}${path}`;
  } catch {
    return null;
  }
}

/** A fact shown with its source instead of a fact code: "From tally.so/features: Tally AI generates…". */
export function factWithSource(fact: { value: string; sourceUrl?: string | null }): string {
  const where = factSourceLabel(fact.sourceUrl);
  const value = /[.!?]$/.test(fact.value.trim()) ? fact.value.trim() : `${fact.value.trim()}.`;
  return where ? `From ${where}: ${value}` : value;
}
