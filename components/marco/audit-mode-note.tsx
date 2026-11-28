import { FlaskConical, Search, TriangleAlert } from "lucide-react";
import type { Mode } from "@/lib/mode";

/**
 * The mode THIS audit ran in, shown under the page title. The banner at the top
 * shows the site's current mode; an audit keeps the mode it ran in (for example
 * one switched to simulation), so its own label is always shown too.
 */
export function AuditModeNote({ mode, brandName }: { mode?: Mode; brandName: string }) {
  if (mode === "SIMULATION") {
    return (
      <p className="flex items-start gap-1.5 rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          <span className="font-semibold">Simulation:</span> Simulation; not a measure of real-world Gemini visibility. Answers
          came from Gemini reading web pages MarCo retrieved.
        </span>
      </p>
    );
  }
  if (mode === "GEMINI_AUDIT") {
    return (
      <p className="flex items-start gap-1.5 text-sm text-slate-500">
        <Search className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>Gemini audit: answers from Gemini with Google Search grounding.</span>
      </p>
    );
  }
  return (
    <p className="flex items-start gap-1.5 text-sm text-slate-500">
      <FlaskConical className="mt-0.5 size-4 shrink-0 text-yellow-700" aria-hidden="true" />
      <span>Sample results for {brandName}, a fictional company. No real audit was run.</span>
    </p>
  );
}
