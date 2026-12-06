import { CircleCheck, PenLine, Search, type LucideIcon } from "lucide-react";
import type { ActionOutcome } from "@/lib/types";

/** The three groups of "What to fix", in order. */
export const FIX_GROUPS: { outcome: ActionOutcome; title: string; icon: LucideIcon; empty: string }[] = [
  { outcome: "correction", title: "Fix now", icon: PenLine, empty: "Nothing needs a correction." },
  { outcome: "investigate", title: "Look into", icon: Search, empty: "Nothing to look into." },
  { outcome: "no_correction", title: "Nothing to fix", icon: CircleCheck, empty: "No items." },
];

export type FixSummaryItem = { href: string; number: number; title: string; outcome: ActionOutcome };

/** A row of three tiles (Fix now · Look into · Nothing to fix), each listing its items as one-line links. */
export function FixSummary({ items, label = "Summary of what to fix" }: { items: FixSummaryItem[]; label?: string }) {
  return (
    <nav aria-label={label} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {FIX_GROUPS.map((g) => {
        const list = items.filter((i) => i.outcome === g.outcome);
        const Icon = g.icon;
        return (
          <div key={g.outcome} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-800">
              <span className="inline-flex items-center gap-1.5">
                <Icon className="size-4 text-slate-500" aria-hidden="true" />
                {g.title}
              </span>
              <span className="font-mono text-slate-600">{list.length}</span>
            </p>
            {list.length ? (
              <ul className="mt-2 space-y-1.5">
                {list.map((i) => (
                  <li key={i.href} className="truncate text-sm" title={i.title}>
                    <a href={i.href} className="text-indigo-700 underline-offset-2 hover:underline">
                      <span className="font-mono text-slate-500">{i.number}.</span> {i.title}
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-slate-500">{g.empty}</p>
            )}
          </div>
        );
      })}
    </nav>
  );
}
