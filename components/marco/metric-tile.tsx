"use client";

import { useState } from "react";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { FINDING_STYLES } from "@/lib/findings";
import { metricTone } from "@/lib/metric-tone";
import { Popover as PopoverPrimitive } from "radix-ui";

type Props = {
  /** Metric id, e.g. "unaided-mention": picks the colour of the left edge from the result. */
  id?: string;
  /** Metric name in sentence case, e.g. "Unaided brand mention rate". */
  label: string;
  /** e.g. 3 in "3 of 10". */
  count: number;
  /** e.g. 10 in "3 of 10". 0 means nothing to measure, shown as "N/A". */
  total: number;
  /** One-line plain-English explanation shown under the number. */
  explanation: string;
  /** How it's calculated, shown in the info popover (opens on hover, tap or click). */
  howCalculated: string;
  /** Shown instead of the explanation when the metric is N/A. */
  notApplicableReason?: string;
  /** Small secondary line, e.g. "Any source listed: 4 of 5". */
  secondary?: string;
  className?: string;
};

/** Counts are always shown with rates. Never combined into a single score. */
export function MetricTile({ id, label, count, total, explanation, howCalculated, notApplicableReason, secondary, className }: Props) {
  // A popover rather than a hover-only tooltip, so it also works on phones.
  const [open, setOpen] = useState(false);
  const notApplicable = total === 0;
  const rate = notApplicable ? null : Math.round((count / total) * 100);

  const tone = metricTone(id ?? "", count, total);
  const edge = tone === "neutral" ? "border-l-slate-300" : FINDING_STYLES[tone].edge;

  return (
    <div className={cn("card-lift flex flex-col gap-3 rounded-2xl border border-l-4 border-slate-200 bg-white p-6 shadow-sm", edge, className)}>
      <div className="flex items-start justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-700">{label}</h4>
        <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
          <PopoverPrimitive.Trigger
            onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(true)}
            onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(false)}
            className="-m-1 inline-flex min-h-6 min-w-6 items-center justify-center rounded-md p-1 text-slate-500 hover:text-slate-600 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            aria-label={`How "${label}" is calculated`}
          >
            <Info className="size-4" aria-hidden="true" />
          </PopoverPrimitive.Trigger>
          <PopoverPrimitive.Portal>
            <PopoverPrimitive.Content
              side="top"
              sideOffset={6}
              collisionPadding={16}
              onOpenAutoFocus={(e) => e.preventDefault()}
              className="z-50 max-w-72 space-y-1.5 rounded-md bg-slate-900 px-3 py-2 text-sm text-white shadow-md"
            >
              {!notApplicable && <p className="font-medium">{explanation}</p>}
              <p>{howCalculated}</p>
            </PopoverPrimitive.Content>
          </PopoverPrimitive.Portal>
        </PopoverPrimitive.Root>
      </div>

      {notApplicable ? (
        <>
          <p className="font-mono text-4xl font-bold tracking-tight text-slate-900">N/A</p>
          <p className="text-sm text-slate-600">{notApplicableReason ?? "Nothing to measure yet."}</p>
        </>
      ) : (
        <div className="space-y-0.5">
          <p className="font-mono text-4xl font-bold tracking-tight text-slate-900">
            {count} <span className="text-xl font-medium text-slate-500">of</span> {total}
          </p>
          <p className="font-mono text-sm font-medium text-slate-500">{rate}%</p>
        </div>
      )}
      {/* The explanation is in the info popover; keep it for screen readers next to the number too. */}
      {!notApplicable && <p className="sr-only">{explanation}</p>}
      {secondary && <p className="font-mono text-xs text-slate-500">{secondary}</p>}
    </div>
  );
}
