import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export const JOURNEY = ["Snapshot", "Confirm facts", "Deep audit", "Fix", "Re-audit"] as const;
export type JourneyStep = (typeof JOURNEY)[number];

/** Optional extras shown with a step's name (website coverage belongs to "Confirm facts"). */
export const STEP_EXTRA: Partial<Record<JourneyStep, string>> = { "Confirm facts": "coverage (optional)" };

const withExtra = (s: JourneyStep) => (STEP_EXTRA[s] ? `${s} · ${STEP_EXTRA[s]}` : s);

/**
 * Where the customer is in MarCo's flow. Phones get a compact "Step 3 of 5"
 * line with a segmented bar; wider screens show every step's name.
 */
export function JourneySteps({ current, compact = false, onDark = false }: { current: JourneyStep; compact?: boolean; onDark?: boolean }) {
  const idx = JOURNEY.indexOf(current);
  if (compact) {
    // One quiet line on every screen size (reports put the title first).
    return (
      <nav aria-label="Your progress" className={cn("flex items-center gap-3 text-sm print:hidden", onDark ? "text-slate-300" : "text-slate-500")}>
        <span>
          Step {idx + 1} of {JOURNEY.length} · <span className={cn("font-medium", onDark ? "text-white" : "text-slate-700")}>{withExtra(current)}</span>
          {idx < JOURNEY.length - 1 && <> · next: {JOURNEY[idx + 1]}</>}
        </span>
        <span className="flex w-24 gap-1" aria-hidden="true">
          {JOURNEY.map((s, i) => (
            <span key={s} className={cn("h-1 flex-1 rounded-full", i <= idx ? (onDark ? "bg-indigo-400" : "bg-indigo-600") : onDark ? "bg-white/15" : "bg-slate-200")} />
          ))}
        </span>
      </nav>
    );
  }
  return (
    <nav aria-label="Your progress" className="space-y-2">
      <p className="text-sm text-slate-600 sm:hidden">
        Step {idx + 1} of {JOURNEY.length} · <span className="font-medium text-slate-900">{withExtra(current)}</span>
      </p>
      <div className="flex gap-1 sm:hidden" aria-hidden="true">
        {JOURNEY.map((s, i) => (
          <span key={s} className={cn("h-1 flex-1 rounded-full", i <= idx ? "bg-indigo-600" : "bg-slate-200")} />
        ))}
      </div>
      <ol className="hidden flex-wrap items-center gap-x-2 gap-y-2 text-sm sm:flex">
        {JOURNEY.map((s, i) => {
          const state = i < idx ? "done" : i === idx ? "current" : "todo";
          return (
            <li key={s} className="flex items-center gap-2" aria-current={state === "current" ? "step" : undefined}>
              <span
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full border text-xs font-medium",
                  state === "done" && "border-indigo-600 bg-indigo-600 text-white",
                  state === "current" && "border-indigo-600 text-indigo-700",
                  state === "todo" && "border-slate-300 text-slate-500",
                )}
              >
                {state === "done" ? <Check className="size-3.5" aria-hidden="true" /> : i + 1}
              </span>
              <span className={cn(state === "todo" ? "text-slate-500" : state === "current" ? "font-medium text-slate-900" : "text-slate-600")}>
                {s}
                {STEP_EXTRA[s] && <span className="font-normal text-slate-500"> · {STEP_EXTRA[s]}</span>}
                {state === "done" && <span className="sr-only"> (done)</span>}
              </span>
              {i < JOURNEY.length - 1 && <span aria-hidden="true" className="mx-1 h-px w-4 bg-slate-200" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
