import { ShieldQuestion } from "lucide-react";
import { EvidenceQuote } from "@/components/marco/evidence-quote";
import { displayQuote } from "@/lib/answer-format";
import { FindingBadge } from "@/components/marco/finding-badge";
import { EvidenceRuleTip } from "@/components/marco/info-tip";
import { EVIDENCE_RULE } from "@/lib/priority";
import { FindingFeedback } from "@/components/marco/finding-feedback";
import type { Finding } from "@/lib/results";
import type { FeedbackReason } from "@/lib/types";
import { FOCUS_AREA_LABELS } from "@/lib/types";

function safeHref(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** One finding: badge, the AI's exact words, sources, and why it matters. */
export function FindingCard({
  finding,
  feedback,
}: {
  finding: Finding;
  /** Show "Is this finding right?" (signed-in owners only). */
  feedback?: { auditId: string; initial?: { verdict: "yes" | "no"; reason: FeedbackReason | null } };
}) {
  const factHref = finding.fact ? safeHref(finding.fact.sourceUrl) : null;
  return (
    <article id={`finding-${finding.id}`} className="scroll-mt-6 space-y-4 rounded-xl border bg-card p-6 transition-shadow hover:shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <FindingBadge kind={finding.kind} potential={finding.potential} />
        <span className="text-sm text-slate-500">{FOCUS_AREA_LABELS[finding.focusArea]}</span>
      </div>
      <h3 className="font-semibold text-slate-900">{finding.title}</h3>
      {finding.kind === "coverage_gap" && (
        <p className="text-sm text-slate-500">
          AI answer to: “{finding.question}”{" "}
          {factHref && (
            <a href={factHref} target="_blank" rel="noopener noreferrer nofollow" className="text-indigo-600 hover:underline">
              Source
            </a>
          )}
        </p>
      )}
      {finding.needsVerification && (
        <p className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950">
          <ShieldQuestion className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Needs verification: MarCo&apos;s reading called this a conflict, but the numbers match your website, so it
          isn&apos;t labelled inaccurate.
        </p>
      )}
      {finding.priority && (
        <p className="text-sm text-slate-500">
          Priority: buyer relevance <span className="font-mono text-slate-700">{finding.priority.relevance}/3</span>,
          business impact <span className="font-mono text-slate-700">{finding.priority.impact}/3</span>, evidence:{" "}
          <span className="text-slate-700">{finding.priority.strength}</span> <EvidenceRuleTip rule={EVIDENCE_RULE} />
          {finding.priority.occurrences > 1 && ` (seen in ${finding.priority.occurrences} answers)`}
        </p>
      )}
      {finding.kind !== "coverage_gap" && (
        <EvidenceQuote
          quote={displayQuote(finding.quote)}
          attribution={`AI answer to: “${finding.question}”`}
          sources={finding.citations}
          whyItMatters={finding.whyItMatters}
        />
      )}
      {finding.fact && finding.kind !== "coverage_gap" && (
        <p className="rounded-lg border border-dashed p-3 text-sm text-slate-700">
          <span className="font-medium">Your website says: </span>
          {finding.fact.value}.{" "}
          {factHref && (
            <a href={factHref} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-indigo-600 hover:underline">
              Source
            </a>
          )}
        </p>
      )}
      {feedback && <FindingFeedback auditId={feedback.auditId} findingId={finding.id} initial={feedback.initial} />}
    </article>
  );
}
