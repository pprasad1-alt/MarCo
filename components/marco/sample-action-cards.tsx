import { FlaskConical, Wrench } from "lucide-react";
import { CardDetails } from "@/components/marco/card-details";
import { EvidenceQuote, SourcesCited } from "@/components/marco/evidence-quote";
import { PlainPair } from "@/components/marco/plain-finding";
import { FindingBadge } from "@/components/marco/finding-badge";
import { FixSummary } from "@/components/marco/fix-summary";
import { InfoTip } from "@/components/marco/info-tip";
import { OutcomeBadge } from "@/components/marco/outcome-badge";
import {
  SampleActionsExport,
  SampleDraftSwitch,
} from "@/components/marco/sample-draft-switch";
import { SectionHeading } from "@/components/marco/section-heading";
import { FINDING_STYLES } from "@/lib/findings";
import { EFFORT_LABELS, EFFORT_RULE } from "@/lib/priority";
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

/** Sources the AI cited for this card's quotes, once each. */
function sourcesOf(c: SampleActionCard) {
  const seen = new Set<string>();
  return c.points.flatMap((p) => (p.ai.type === "quote" ? p.ai.citations : [])).filter((s) => (seen.has(s.url) ? false : (seen.add(s.url), true)));
}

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
                  </div>
                </div>
              </div>
              {c.outcome === "no_correction" ? (
                // Nothing to fix: one line.
                <p className="text-slate-800">{c.observedIssue}</p>
              ) : (
                <>
                  {c.points.map((p, k) => (
                    <PlainPair key={k} point={p} />
                  ))}
                  <div className="space-y-2 text-slate-800">
                    <p>
                      <span className="font-semibold">The fix:</span>{" "}
                      {c.recommendedAction}
                    </p>
                    <p>
                      <span className="font-semibold">Why it matters:</span>{" "}
                      {c.reason}
                    </p>
                  </div>

                  {c.drafts && (
                    <CardDetails summary="Draft" open>
                      <SampleDraftSwitch
                        cardId={c.id}
                        drafts={c.drafts}
                        facts={c.facts}
                      />
                    </CardDetails>
                  )}

                  <CardDetails summary="More details">
                    <Part label="Content check">
                      <span className="font-medium">
                        {c.contentCheck.label}.
                      </span>{" "}
                      {c.contentCheck.note}
                    </Part>
                    {sourcesOf(c).length > 0 && (
                      <div className="text-sm">
                        <SourcesCited sources={sourcesOf(c)} />
                      </div>
                    )}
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
                      </Part>
                    )}
                    {c.effort && (
                      <Part label="Effort">
                        <span className="inline-flex items-center gap-1">
                          {EFFORT_LABELS[c.effort]}{" "}
                          <InfoTip label="How effort is decided">
                            {EFFORT_RULE}
                          </InfoTip>
                        </span>
                      </Part>
                    )}
                    <Part label="Where">{c.destination}</Part>
                    {c.supportingEvidence && (
                      <Part label={c.supportingEvidence.label}>
                        <EvidenceQuote
                          quote={c.supportingEvidence.quote}
                          attribution={c.supportingEvidence.attribution}
                          sources={[]}
                        />
                      </Part>
                    )}
                  </CardDetails>
                </>
              )}
            </article>
          </li>
        ))}
      </ol>
    </section>
  );
}
