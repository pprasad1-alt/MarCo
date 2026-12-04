import type { LucideIcon } from "lucide-react";
import { ArrowLeftRight, CircleCheck, CircleDashed, SearchX } from "lucide-react";
import { COVERAGE_LABELS } from "@/lib/coverage";
import type { CoverageStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const STYLE: Record<CoverageStatus, { icon: LucideIcon; chip: string; card: string }> = {
  answered: { icon: CircleCheck, chip: "border-emerald-200 bg-emerald-50 text-emerald-800", card: "border-l-emerald-500" },
  partly: { icon: CircleDashed, chip: "border-amber-200 bg-amber-50 text-amber-900", card: "border-l-amber-500" },
  not_found: { icon: SearchX, chip: "border-blue-200 bg-blue-50 text-blue-800", card: "border-l-blue-500" },
  conflicting: { icon: ArrowLeftRight, chip: "border-rose-200 bg-rose-50 text-rose-800", card: "border-l-rose-500" },
};

/** A coverage status as icon + text + colour. */
export function CoverageBadge({ status }: { status: CoverageStatus }) {
  const s = STYLE[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm font-medium whitespace-nowrap", s.chip)}>
      <s.icon className="size-4 shrink-0" aria-hidden="true" />
      {COVERAGE_LABELS[status]}
    </span>
  );
}


/** The 4px left edge for a coverage result card. */
export const COVERAGE_CARD_EDGE: Record<CoverageStatus, string> = Object.fromEntries(Object.entries(STYLE).map(([k, v]) => [k, v.card])) as Record<CoverageStatus, string>;
