import { ChevronDown, MessagesSquare } from "lucide-react";
import { EvidenceQuote } from "@/components/marco/evidence-quote";
import { FindingBadge } from "@/components/marco/finding-badge";
import { FindingFeedback } from "@/components/marco/finding-feedback";
import { FactSource, FixLink } from "@/components/marco/finding-card";
import { displayQuote } from "@/lib/answer-format";
import type { AnswerView } from "@/lib/results";
import type { FeedbackReason, FindingKind } from "@/lib/types";
import { FOCUS_AREA_LABELS } from "@/lib/types";

type FeedbackProps = { auditId: string; byFinding: Record<string, { verdict: "yes" | "no"; reason: FeedbackReason | null }> };

/** Most important first; checks that matched a fact last. */
const CHECK_ORDER: FindingKind[] = ["inaccurate", "partly_accurate", "brand_confusion", "unverifiable", "coverage_gap", "visibility_gap", "accurate"];

type FixLinks = Record<string, { href: string; title: string }>;

function Findings({
  findings,
  brandName,
  site,
  feedback,
  fixLinks,
}: {
  findings: AnswerView["findings"];
  brandName: string;
  site?: string | null;
  feedback?: FeedbackProps;
  fixLinks?: FixLinks;
}) {
  if (findings.length === 0) return <p className="text-sm text-slate-500">No findings for this answer.</p>;
  const sorted = [...findings].sort((a, b) => CHECK_ORDER.indexOf(a.kind) - CHECK_ORDER.indexOf(b.kind));
  const quiet = findings.filter((f) => f.kind === "accurate" || f.kind === "unverifiable").length;
  return (
    <details className="group/checks rounded-lg border print:border-0">
      <summary className="flex cursor-pointer print:hidden list-none items-center justify-between gap-2 p-3 text-sm font-medium text-slate-700 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
        Show all {findings.length} {findings.length === 1 ? "check" : "checks"}
        <ChevronDown className="size-4 text-slate-500 transition-transform group-open/checks:rotate-180" aria-hidden="true" />
      </summary>
      <ul className="space-y-2 border-t p-3 print:border-0 print:p-0">
        {sorted.map((f) => (
          // Printed: only the checks that need attention; the rest are summed up in one line below.
          <li key={f.id} className={f.kind === "accurate" || f.kind === "unverifiable" ? "space-y-1.5 print:hidden" : "space-y-1.5"}>
            <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-3">
              <FindingBadge kind={f.kind} potential={f.potential} className="self-start" />
              <span className="text-sm text-slate-700">
                {f.kind === "visibility_gap"
                  ? `${brandName} wasn't included.`
                  : f.kind === "coverage_gap"
                    ? `Left out: ${f.fact?.value ?? "a relevant fact"}.`
                    : `“${displayQuote(f.quote)}”`}
              </span>
            </div>
            {f.fact && f.kind !== "coverage_gap" && f.kind !== "visibility_gap" && (
              <p className="text-sm text-slate-600">
                {f.kind === "accurate" && <span className="text-slate-700">{f.title}. </span>}
                <FactSource fact={f.fact} />
              </p>
            )}
            {fixLinks?.[f.id] && <FixLink {...fixLinks[f.id]} />}
            {feedback && <FindingFeedback auditId={feedback.auditId} findingId={f.id} initial={feedback.byFinding[f.id]} compact />}
          </li>
        ))}
        {quiet > 0 && (
          <li className="hidden text-sm text-slate-600 print:block">
            + {quiet} more {quiet === 1 ? "claim" : "claims"} matched {site ?? `${brandName}'s website`} or couldn&apos;t be checked
          </li>
        )}
      </ul>
    </details>
  );
}

/**
 * Collapsible list of every answer with its findings. Snapshots list each
 * question once; deep audits group the 3 runs under each of the 5 questions.
 */
export function AnswersList({
  answers,
  brandName,
  deep = false,
  manualNote,
  title,
  feedback,
  fixLinks,
  site,
}: {
  answers: AnswerView[];
  /** The company's website host (e.g. "tally.so"), for the printed "+ N more claims matched …" line. */
  site?: string | null;
  brandName: string;
  deep?: boolean;
  /** Manually collected samples: shown with every answer, e.g. "Collected manually · 29 Nov 2026". */
  manualNote?: string;
  title?: string;
  /** Show "Is this finding right?" on every finding (signed-in owners only). */
  feedback?: FeedbackProps;
  /** Sample report: links from findings to their action cards in "What to fix". */
  fixLinks?: FixLinks;
}) {
  // Group runs by question, keeping the order the questions were asked.
  const groups: AnswerView[][] = [];
  for (const a of answers) {
    const g = groups.find((x) => x[0].prompt.id === a.prompt.id);
    if (g) g.push(a);
    else groups.push([a]);
  }

  return (
    <section aria-labelledby="all-answers">
      <details className="group reveal rounded-2xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl p-6 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
          <span className="flex items-start gap-3">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
              <MessagesSquare className="size-5" aria-hidden="true" />
            </span>
            <span>
            <span id="all-answers" className="block text-xl font-semibold tracking-tight">
              {title ?? (deep ? `Results by question` : `See all ${answers.length} answers`)}
            </span>
            <span className="text-sm text-slate-500">
              {deep
                ? `${groups.length} questions, ${answers.length} answers, with the AI’s full words for every run.`
                : "Every question we asked and the AI’s full answer."}
            </span>
            </span>
          </span>
          <ChevronDown
            className="size-5 shrink-0 text-slate-500 transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <ol className="space-y-4 border-t p-4 sm:p-6">
          {groups.map((runs, i) => {
            const { prompt } = runs[0];
            return (
              <li key={prompt.id} className="space-y-3 rounded-xl border border-slate-200 p-4 sm:p-5">
                <p className="text-sm text-slate-500">
                  Question {i + 1} · {FOCUS_AREA_LABELS[prompt.focusArea]} ·{" "}
                  {prompt.type === "discovery" ? `Discovery (doesn't name ${brandName})` : `About ${brandName}`}
                </p>
                <h3 className="font-semibold text-slate-900">{runs[0].run.promptText}</h3>
                {runs.map(({ run, findings }) => (
                  <div key={run.id} className="space-y-3 border-t pt-3 first-of-type:border-t-0 first-of-type:pt-0">
                    {deep && <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Run {run.runNumber}</p>}
                    {manualNote && <p className="text-sm text-slate-500">{manualNote}</p>}
                    <EvidenceQuote quote={run.answer ?? ""} sources={run.rawCitations} formatted />
                    <Findings findings={findings} brandName={brandName} site={site} feedback={feedback} fixLinks={fixLinks} />
                  </div>
                ))}
              </li>
            );
          })}
        </ol>
      </details>
    </section>
  );
}
