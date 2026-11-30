import { Receipt } from "lucide-react";
import { formatUsd, PURPOSE_LABELS, summarizeCosts } from "@/lib/costs";
import type { UsageRecord } from "@/lib/types";

/** Debug view (?debug=1): what this audit used, and its estimated cost at paid rates. */
export function CostSummaryBox({ usage }: { usage?: UsageRecord[] }) {
  const s = summarizeCosts(usage);
  return (
    <section aria-labelledby="cost-summary" className="space-y-3 rounded-2xl border border-dashed border-slate-300 p-4 text-sm sm:p-5">
      <h2 id="cost-summary" className="flex items-center gap-2 font-semibold text-slate-900">
        <Receipt className="size-4 text-slate-500" aria-hidden="true" />
        Estimated cost (debug)
      </h2>
      {s.lines.length === 0 ? (
        <p className="text-slate-600">No Gemini or Tavily calls were recorded for this audit (mock data, or run before cost logging).</p>
      ) : (
        <>
          <p className="text-slate-700">
            <span className="font-mono text-lg font-semibold text-slate-900">{formatUsd(s.totalUsd)}</span> at paid rates ·{" "}
            {s.geminiCalls} Gemini calls · {s.tavilyCredits} Tavily credits
            {s.creditsEstimated && " (some estimated)"}
          </p>
          {s.unknownRateCalls > 0 && (
            <p className="text-amber-800">
              {s.unknownRateCalls} call{s.unknownRateCalls === 1 ? "" : "s"} used a model without a known rate ({s.models.join(", ")}
              ), so {s.unknownRateCalls === 1 ? "it isn't" : "they aren't"} in the total. Add the rate in lib/pricing-rates.ts.
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-1 pr-3 font-medium">What</th>
                  <th className="py-1 pr-3 font-medium">Calls</th>
                  <th className="py-1 pr-3 font-medium">Tokens in / out</th>
                  <th className="py-1 pr-3 font-medium">Searches</th>
                  <th className="py-1 pr-3 font-medium">Credits</th>
                  <th className="py-1 font-medium">Est. cost</th>
                </tr>
              </thead>
              <tbody className="font-mono text-slate-800">
                {s.lines.map((l) => (
                  <tr key={`${l.provider}-${l.purpose}`} className="border-t">
                    <td className="py-1 pr-3 font-sans">{PURPOSE_LABELS[l.purpose]}</td>
                    <td className="py-1 pr-3">{l.calls}</td>
                    <td className="py-1 pr-3">
                      {l.provider === "gemini" ? `${l.inputTokens.toLocaleString("en-US")} / ${l.outputTokens.toLocaleString("en-US")}` : "–"}
                    </td>
                    <td className="py-1 pr-3">{l.provider === "gemini" ? l.searchQueries : "–"}</td>
                    <td className="py-1 pr-3">{l.provider === "tavily" ? l.credits : "–"}</td>
                    <td className="py-1">
                      {formatUsd(l.estCostUsd)}
                      {l.unknownRateCalls > 0 && <span className="font-sans text-amber-800"> + {l.unknownRateCalls} unknown</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="text-slate-500">
        Estimates use the rates in lib/pricing-rates.ts (recheck them on the Gemini and Tavily pricing pages). On a free-tier
        API key the actual charge is $0.
      </p>
    </section>
  );
}
