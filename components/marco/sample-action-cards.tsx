import { FlaskConical, Wrench } from "lucide-react";
import { EvidenceQuote } from "@/components/marco/evidence-quote";
import { FindingBadge } from "@/components/marco/finding-badge";
import { EvidenceRuleTip, InfoTip } from "@/components/marco/info-tip";
import { OutcomeBadge } from "@/components/marco/outcome-badge";
import { SampleActionsExport, SampleDraftSwitch } from "@/components/marco/sample-draft-switch";
import { SectionHeading } from "@/components/marco/section-heading";
import { displayQuote } from "@/lib/answer-format";
import { FINDING_STYLES, STRENGTH_LABELS } from "@/lib/findings";
import { EFFORT_LABELS, EFFORT_RULE, EVIDENCE_RULE } from "@/lib/priority";
import { SAMPLE_ACTIONS_LABEL, sampleActionsMarkdown, type SampleActionCard } from "@/lib/sample-actions";
import { cn } from "@/lib/utils";

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1", className)}>
      <dt className="text-sm font-medium text-slate-600">{label}</dt>
      <dd className="text-slate-900">{children}</dd>
    </div>
  );
}

/** "What to fix" on the Tally sample: read-only action cards, tinted by finding type. */
export function SampleActionCards({ brandName, cards }: { brandName: string; cards: SampleActionCard[] }) {
  return (
    <section className="space-y-6" aria-labelledby="what-to-fix">
      <SectionHeading
        id="what-to-fix"
        icon={Wrench}
        aside={
          <InfoTip label="About these action cards">
            Built with MarCo&apos;s fixed rules and template writer from the sample&apos;s saved findings and facts. No AI wrote them. Read-only: nothing here can be approved or published.
          </InfoTip>
        }
      >
        What to fix
      </SectionHeading>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {SAMPLE_ACTIONS_LABEL}
        </p>
        <SampleActionsExport fileName={`marco-${brandName.toLowerCase()}-what-to-fix.md`} markdown={sampleActionsMarkdown(brandName, cards)} />
      </div>
      <ol className="grid gap-6">
        {cards.map((c, i) => (
          <li key={c.id}>
            <article
              id={c.id}
              aria-labelledby={`${c.id}-title`}
              className={cn("reveal scroll-mt-20 space-y-5 rounded-2xl border border-l-[3px] p-6 shadow-sm sm:p-8", FINDING_STYLES[c.kind].surface, FINDING_STYLES[c.kind].edge)}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-bold text-slate-700">{i + 1}</span>
                <FindingBadge kind={c.kind} potential={c.potential} />
                <OutcomeBadge outcome={c.outcome} />
              </div>
              <h3 id={`${c.id}-title`} className="text-lg font-semibold text-slate-900">
                {c.title}
              </h3>
              <dl className="grid gap-4 sm:grid-cols-2">
                <Field label="Assistant">{c.assistant}</Field>
                <Field label="Priority">
                  {c.priority ? (
                    <>
                      Buyer relevance <span className="font-mono font-bold">{c.priority.relevance}/3</span>, business impact{" "}
                      <span className="font-mono font-bold">{c.priority.impact}/3</span>, evidence {STRENGTH_LABELS[c.priority.strength].toLowerCase()}{" "}
                      <EvidenceRuleTip rule={EVIDENCE_RULE} />
                    </>
                  ) : (
                    "Not needed"
                  )}
                </Field>
                <Field label="Effort">
                  {c.effort ? EFFORT_LABELS[c.effort] : "None"} <InfoTip label="How effort is decided">{EFFORT_RULE}</InfoTip>
                </Field>
                <Field label="Destination">{c.destination}</Field>
                <Field label="Observed issue" className="sm:col-span-2">
                  {c.observedIssue}
                </Field>
              </dl>
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-600">Evidence</p>
                <EvidenceQuote quote={displayQuote(c.evidence.quote)} attribution={c.evidence.attribution} sources={c.evidence.citations} formatted />
              </div>
              <dl className="grid gap-4">
                <Field label="Content check">
                  <span className="font-medium">{c.contentCheck.label}.</span> {c.contentCheck.note}
                </Field>
                <Field label="Recommended action">{c.recommendedAction}</Field>
                <Field label="Reason">{c.reason}</Field>
              </dl>
              {c.drafts && <SampleDraftSwitch cardId={c.id} drafts={c.drafts} facts={c.facts} />}
            </article>
          </li>
        ))}
      </ol>
    </section>
  );
}
