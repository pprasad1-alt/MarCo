import { ArrowDown } from "lucide-react";
import type { Summary } from "@/lib/summary";

/** Up to 3 plain sentences from the results, then "Start here" to the top finding. */
export function SummaryBox({ summary }: { summary: Summary }) {
  if (summary.sentences.length === 0) return null;
  return (
    <section aria-labelledby="summary" className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-5 sm:p-6">
      <h2 id="summary" className="sr-only">
        Summary
      </h2>
      <p className="text-lg font-semibold text-slate-900">{summary.sentences[0]}</p>
      {summary.sentences.length > 1 && (
        <ul className="space-y-1 text-slate-700">
          {summary.sentences.slice(1).map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      )}
      {summary.startHereId && (
        <a href={`#finding-${summary.startHereId}`} className="inline-flex items-center gap-1.5 font-medium text-indigo-700 hover:underline">
          Start here
          <ArrowDown className="size-4" aria-hidden="true" />
        </a>
      )}
    </section>
  );
}
