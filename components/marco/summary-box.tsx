import { ArrowDown, ListChecks } from "lucide-react";
import type { Summary } from "@/lib/summary";

/** Up to 3 plain sentences from the results, then "Start here" to the top finding. */
export function SummaryBox({ summary }: { summary: Summary }) {
  if (summary.sentences.length === 0) return null;
  return (
    <section
      aria-labelledby="summary"
      className="reveal relative space-y-4 overflow-hidden rounded-2xl border border-slate-200 border-l-[6px] border-l-indigo-600 bg-white p-6 shadow-md sm:p-8"
    >
      <h2 id="summary" className="flex items-center gap-2 text-sm font-semibold tracking-wide text-indigo-700 uppercase">
        <ListChecks className="size-5" aria-hidden="true" />
        Summary
      </h2>
      <p className="text-xl leading-snug font-semibold tracking-tight text-slate-900 sm:text-2xl">{summary.sentences[0]}</p>
      {summary.sentences.length > 1 && (
        <ul className="space-y-2 text-slate-700">
          {summary.sentences.slice(1).map((s) => (
            <li key={s} className="flex items-start gap-2.5">
              <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-indigo-400" aria-hidden="true" />
              <span>{s}</span>
            </li>
          ))}
        </ul>
      )}
      {summary.startHereId && (
        <a href={`#finding-${summary.startHereId}`} className="inline-flex items-center gap-1.5 font-semibold text-indigo-700 hover:underline">
          Start here
          <ArrowDown className="size-4" aria-hidden="true" />
        </a>
      )}
    </section>
  );
}
