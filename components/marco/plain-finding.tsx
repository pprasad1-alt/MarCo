import { ChevronDown, Globe, Quote, SearchX, Wrench } from "lucide-react";
import { SourcesCited } from "@/components/marco/evidence-quote";
import { FindingBadge } from "@/components/marco/finding-badge";
import { displayQuote } from "@/lib/answer-format";
import { FINDING_STYLES } from "@/lib/findings";
import type { PlainPoint } from "@/lib/plain-finding";
import { cn } from "@/lib/utils";

/** Tint of the "AI said" box: red for a wrong claim, the finding's own colour otherwise. */
const SAID_TINT: Partial<Record<PlainPoint["kind"], string>> = {
  inaccurate: "border-rose-200 bg-rose-50",
  partly_accurate: "border-amber-200 bg-amber-50",
  brand_confusion: "border-orange-200 bg-orange-50",
  coverage_gap: "border-violet-200 bg-violet-50",
  visibility_gap: "border-blue-200 bg-blue-50",
  unverifiable: "border-amber-200 bg-amber-50",
};

function safeHref(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** "Gemini's answer", or "Gemini's and Claude's answers". */
function answerOf(assistant: string): string {
  const names = assistant.split(/ and /);
  return names.length > 1 ? `${names.slice(0, -1).map((n) => `${n}'s`).join(", ")} and ${names.at(-1)}'s answers` : `${assistant}'s answer`;
}

/**
 * "AI said" and "Your website says", side by side on desktop and stacked on phones.
 * The quote is the AI's exact words; an omission shows the question and what was left out.
 * `websiteLabel`: "Your website says" on the owner's report, "Tally's website says" on public pages.
 */
export function PlainPair({ point, websiteLabel = "Your website says" }: { point: PlainPoint; websiteLabel?: string }) {
  const site = point.website;
  const href = site ? safeHref(site.href) : null;
  const ai = point.ai;
  return (
    <div className={cn("grid gap-3", site && "md:grid-cols-2")}>
      <div className={cn("space-y-1.5 rounded-xl border p-4", SAID_TINT[point.kind] ?? "border-slate-200 bg-slate-50")}>
        <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-700">
          {ai.type === "quote" ? <Quote className="size-4" aria-hidden="true" /> : <SearchX className="size-4" aria-hidden="true" />}
          {ai.type === "quote" ? `${ai.assistant} said` : "AI left out"}
        </p>
        {ai.type === "quote" ? (
          <blockquote className="break-words text-slate-900">“{displayQuote(ai.quote)}”</blockquote>
        ) : (
          <>
            <p className="text-slate-900">
              Asked: “{ai.question}” {answerOf(ai.assistant)} didn&apos;t mention: <span className="font-semibold">{ai.missing}</span>.
            </p>
            {ai.namedInstead && ai.namedInstead.length > 0 && (
              <p className="text-sm text-slate-700">
                <span className="font-medium">Named instead: </span>
                {ai.namedInstead.slice(0, 6).join(", ")}
              </p>
            )}
          </>
        )}
      </div>
      {site && (
        <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-700">
            <Globe className="size-4" aria-hidden="true" />
            {site.page ? websiteLabel : websiteLabel.replace(/website says$/, "confirmed fact")}
          </p>
          <p className="break-words text-slate-900">
            {site.page &&
              (href ? (
                <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="font-medium text-emerald-900 underline underline-offset-2">
                  {site.page}
                </a>
              ) : (
                <span className="font-medium">{site.page}</span>
              ))}
            {site.page ? ": " : ""}
            {site.text}
          </p>
        </div>
      )}
    </div>
  );
}

/** Question and sources, folded away under "Details". */
export function PlainDetails({ point, children }: { point: PlainPoint; children?: React.ReactNode }) {
  const citations = point.ai.citations ?? [];
  return (
    <details className="group/d w-full text-sm text-slate-600 sm:w-auto">
      <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-1 font-medium text-slate-600 hover:text-slate-900 [&::-webkit-details-marker]:hidden">
        Details
        <ChevronDown className="size-4 transition-transform group-open/d:rotate-180 print:hidden" aria-hidden="true" />
      </summary>
      <div className="mt-2 space-y-1.5">
        {point.ai.type === "quote" && <p>Question: “{point.ai.question}”</p>}
        {citations.length > 0 ? <SourcesCited sources={citations} /> : point.ai.type === "quote" ? <p>Citation evidence unavailable.</p> : null}
        {children}
      </div>
    </details>
  );
}

/**
 * A Top finding: the problem as the headline, the two lines, one link to the fix (when there is an
 * action card), details folded away. `after` holds extra rows such as "Is this finding right?".
 */
export function PlainFindingCard({
  point,
  fixHref,
  potential,
  websiteLabel,
  after,
  extraDetails,
}: {
  point: PlainPoint;
  fixHref?: string;
  potential?: boolean;
  websiteLabel?: string;
  after?: React.ReactNode;
  extraDetails?: React.ReactNode;
}) {
  const style = FINDING_STYLES[point.kind];
  return (
    <article id={`finding-${point.findingId}`} className={cn("scroll-mt-20 space-y-4 rounded-2xl border border-l-[3px] bg-white p-5 shadow-sm sm:p-6", style.edge)}>
      <div className="space-y-2">
        <FindingBadge kind={point.kind} potential={potential} />
        <h3 className="text-lg font-bold text-slate-900">{point.problem}</h3>
      </div>
      <PlainPair point={point} websiteLabel={websiteLabel} />
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        {fixHref && (
          <a href={fixHref} className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-indigo-700 underline underline-offset-2 hover:text-indigo-800">
            <Wrench className="size-4 shrink-0" aria-hidden="true" />
            See the fix
          </a>
        )}
        <PlainDetails point={point}>{extraDetails}</PlainDetails>
      </div>
      {after}
    </article>
  );
}
