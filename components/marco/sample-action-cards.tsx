import { FlaskConical, Wrench } from "lucide-react";
import { CardDetails } from "@/components/marco/card-details";
import { EvidenceQuote } from "@/components/marco/evidence-quote";
import { FindingBadge } from "@/components/marco/finding-badge";
import { FixSummary } from "@/components/marco/fix-summary";
import { EvidenceRuleTip, InfoTip } from "@/components/marco/info-tip";
import { OutcomeBadge } from "@/components/marco/outcome-badge";
import {
  SampleActionsExport,
  SampleDraftSwitch,
} from "@/components/marco/sample-draft-switch";
import { SectionHeading } from "@/components/marco/section-heading";
import { displayQuote } from "@/lib/answer-format";
import { FINDING_STYLES, STRENGTH_LABELS } from "@/lib/findings";
import { EFFORT_LABELS, EFFORT_RULE, EVIDENCE_RULE } from "@/lib/priority";
import {
  SAMPLE_ACTIONS_LABEL,
  sampleActionsMarkdown,
  type SampleActionCard,
} from "@/lib/sample-actions";
import { cn } from "@/lib/utils";

function Part({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium text-slate-600">{label}</p>
      <div className="text-slate-900">{children}</div>
    </div>
  );
}

const chip =
  "inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-sm text-slate-700";

/** "What to fix" on the Tally sample: a summary row, then compact read-only cards. */
export function SampleActionCards({
  brandName,
  cards,
}: {
  brandName: string;
  cards: SampleActionCard[];
}) {
  return (
    <section className="space-y-6" aria-labelledby="what-to-fix">
      <SectionHeading
        id="what-to-fix"
        icon={Wrench}
        aside={
          <InfoTip label="About these action cards">
            Built with MarCo&apos;s fixed rules from the sample&apos;s saved
            findings and facts. No AI wrote them. Read-only: nothing here can be
            approved or published.
          </InfoTip>
        }
      >
        What to fix
      </SectionHeading>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <p className="flex items-start gap-2 text-sm text-slate-600">
          <FlaskConical
            className="mt-0.5 size-4 shrink-0 text-slate-500"
            aria-hidden="true"
          />
          {SAMPLE_ACTIONS_LABEL}
        </p>
        <SampleActionsExport
          fileName={`marco-${brandName.toLowerCase()}-what-to-fix.md`}
          markdown={sampleActionsMarkdown(brandName, cards)}
        />
      </div>

      <FixSummary
        items={cards.map((c, i) => ({
          href: `#${c.id}`,
          number: i + 1,
          title: c.title,
          outcome: c.outcome,
        }))}
      />

      <ol className="grid gap-4">
        {cards.map((c, i) => (
          <li key={c.id}>
            <article
              id={c.id}
              aria-labelledby={`${c.id}-title`}
              className={cn(
                "scroll-mt-20 space-y-4 rounded-2xl border border-l-[3px] p-5 shadow-sm sm:p-6",
                FINDING_STYLES[c.kind].surface,
                FINDING_STYLES[c.kind].edge,
              )}
            >
              <div className="flex items-start gap-3">
                <span className="font-mono text-lg font-bold text-slate-500">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1 space-y-2">
                  <h3
                    id={`${c.id}-title`}
                    className="text-lg font-semibold text-slate-900"
                  >
                    {c.title}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <FindingBadge kind={c.kind} />
                    <OutcomeBadge outcome={c.outcome} />
                    <span className={chip}>{c.assistant}</span>
                    {c.effort && (
                      <span className={cn(chip, "gap-1")}>
                        {EFFORT_LABELS[c.effort]} effort{" "}
                        <InfoTip label="How effort is decided">
                          {EFFORT_RULE}
                        </InfoTip>
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {c.outcome === "no_correction" ? (
                // Nothing to fix: one line, no evidence section.
                <p className="text-slate-800">{c.observedIssue}</p>
              ) : (
                <>
                  <p className="text-slate-800">
                    <span className="font-medium">What to do:</span>{" "}
                    {c.recommendedAction}
                    {c.destination !== "None" && (
                      <>
                        {" "}
                        <span className="font-medium">Where:</span>{" "}
                        {c.destination}.
                      </>
                    )}
                  </p>

                  <CardDetails summary="Why this matters and evidence">
                    <Part label="Issue">{c.observedIssue}</Part>
                    {c.evidence && (
                      <Part label="What the AI said">
                        <EvidenceQuote
                          quote={displayQuote(c.evidence.quote)}
                          attribution={c.evidence.attribution}
                          sources={c.evidence.citations}
                          formatted
                        />
                      </Part>
                    )}
                    {c.supportingEvidence && (
                      <Part label={c.supportingEvidence.label}>
                        <EvidenceQuote
                          quote={c.supportingEvidence.quote}
                          attribution={c.supportingEvidence.attribution}
                          sources={[]}
                        />
                      </Part>
                    )}
                    <Part label="Content check">
                      <span className="font-medium">
                        {c.contentCheck.label}.
                      </span>{" "}
                      {c.contentCheck.note}
                    </Part>
                    {c.priority && (
                      <Part label="Priority">
                        Buyer relevance{" "}
                        <span className="font-mono font-bold">
                          {c.priority.relevance}/3
                        </span>
                        , business impact{" "}
                        <span className="font-mono font-bold">
                          {c.priority.impact}/3
                        </span>
                        , evidence{" "}
                        {STRENGTH_LABELS[c.priority.strength].toLowerCase()}{" "}
                        <EvidenceRuleTip rule={EVIDENCE_RULE} />
                      </Part>
                    )}
                    <Part label="Reason">{c.reason}</Part>
                  </CardDetails>

                  {c.drafts && (
                    <CardDetails summary="Draft">
                      <SampleDraftSwitch
                        cardId={c.id}
                        drafts={c.drafts}
                        facts={c.facts}
                      />
                    </CardDetails>
                  )}
                </>
              )}
            </article>
          </li>
        ))}
      </ol>
    </section>
  );
}
