import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronDown, PenLine, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EvidenceQuote } from "@/components/marco/evidence-quote";
import { namedBrandsOf } from "@/lib/named-brands";
import { FindingFeedback } from "@/components/marco/finding-feedback";
import { track } from "@/lib/events";
import { feedbackByFinding } from "@/lib/feedback";
import { FindingBadge } from "@/components/marco/finding-badge";
import { JourneySteps } from "@/components/marco/journey-steps";
import { PageBand } from "@/components/marco/page-band";
import { Wrench } from "lucide-react";
import { OutcomeBadge } from "@/components/marco/outcome-badge";
import { StatusPill } from "@/components/marco/status-pill";
import { CONTENT_CHECK_LABELS, STRENGTH_LABELS } from "@/lib/findings";
import { staleIssueIds } from "@/lib/results";
import { getActionBundle } from "@/lib/store";
import { AuditModeNote } from "@/components/marco/audit-mode-note";
import { CoverageBadge } from "@/components/marco/coverage-badge";
import { BackupLabel } from "@/components/marco/backup-label";
import { FOCUS_AREA_LABELS } from "@/lib/types";
import { NoAccess } from "@/components/marco/no-access";
import { EvidenceRuleTip, InfoTip } from "@/components/marco/info-tip";
import { guardPage } from "@/lib/guard";
import { EFFORT_LABELS, EFFORT_RULE, EVIDENCE_RULE, effortFor } from "@/lib/priority";
import { FormatPicker } from "@/components/marco/format-picker";

export const metadata: Metadata = { title: "Corrective action · MarCo", robots: { index: false, follow: false } };

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 border-t pt-5">
      <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{label}</h2>
      <div className="text-slate-800">{children}</div>
    </section>
  );
}

function safeHref(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export default async function ActionPage(props: PageProps<"/action/[id]">) {
  const { id } = await props.params;
  const guard = await guardPage({ actionId: id }, "write", `/action/${id}`);
  if (guard.denied) return <NoAccess signedIn={Boolean(guard.viewer.user)} />;
  const data = await getActionBundle(id);
  if (!data?.bundle.brand) notFound();
  const { action, issue, bundle, latestDraft } = data;
  const brand = bundle.brand!;

  // Evidence: the AI's exact words from each run where the issue showed up.
  const evidence = [
    ...bundle.claims
      .filter((c) => issue.claimIds.includes(c.id))
      .map((c) => ({ runId: c.auditRunId, quote: c.answerExcerpt })),
    ...bundle.gaps
      .filter((g) => issue.gapIds.includes(g.id))
      .map((g) => {
        const run = bundle.runs.find((r) => r.id === g.auditRunId);
        return { runId: g.auditRunId, quote: run?.answer ?? "" };
      }),
  ].flatMap((e) => {
    const run = bundle.runs.find((r) => r.id === e.runId);
    return run ? [{ ...e, run }] : [];
  });
  const factId =
    bundle.claims.find((c) => issue.claimIds.includes(c.id))?.matchedFactId ??
    bundle.gaps.find((g) => issue.gapIds.includes(g.id))?.expectedFactId;
  const fact = factId ? bundle.facts.find((f) => f.id === factId) : undefined;
  const factHref = fact ? safeHref(fact.sourceUrl) : null;
  const isMock = bundle.runs.some((r) => r.mode === "MOCK");
  const feedbackMap = await feedbackByFinding(issue.auditId, guard.viewer.actorId ?? undefined);
  await track("action_card_opened", { userId: guard.viewer.user?.id, props: { mode: bundle.audit.mode ?? null } });
  const stale = staleIssueIds(bundle).has(issue.id);
  const fromCoverage = issue.source === "website_coverage";

  const [firstEvidence, ...moreEvidence] = evidence;
  // Until the customer opens the editor, the draft is untouched: offer to "generate" it.
  const firstLook = action.status === "Draft" && latestDraft?.revisionNumber === 1;
  const effort = effortFor(action);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageBand
        inner="max-w-3xl"
        icon={Wrench}
        eyebrow={`Corrective action · ${bundle.audit.focusArea ? FOCUS_AREA_LABELS[bundle.audit.focusArea] : ""}`}
        title={issue.observedIssue}
        above={
          <>
            <JourneySteps current="Fix" />
            <Link
              href={fromCoverage ? `/audit/${bundle.audit.id}/coverage` : `/audit/${bundle.audit.id}/report`}
              className="inline-flex items-center gap-1 text-sm text-indigo-700 hover:underline"
            >
              <ArrowLeft className="size-4" aria-hidden="true" /> {fromCoverage ? "Back to website coverage" : "Back to the report"}
            </Link>
          </>
        }
      >
        {fromCoverage && issue.coverageStatus ? (
          <span className="flex flex-wrap items-center gap-2">
            <CoverageBadge status={issue.coverageStatus} />
            <span className="text-sm text-slate-600">From your website coverage check</span>
          </span>
        ) : (
          <FindingBadge kind={issue.kind} />
        )}
        <AuditModeNote mode={bundle.audit.mode ?? (isMock ? "MOCK" : undefined)} brandName={brand.name} />
        {bundle.audit.savedAsBackupAt && <BackupLabel ranAt={bundle.audit.createdAt} />}
        {stale && (
          <p
            role="note"
            className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            The fact behind this finding changed after this audit. Any approved draft that relied on it is back in
            review. Run a re-audit to check the finding again.
          </p>
        )}
      </PageBand>

      {/* Summary: the decision first, the evidence after. */}
      <section
        aria-label="Summary"
        className="grid gap-5 rounded-2xl border-2 border-indigo-100 bg-indigo-50/40 p-5 sm:grid-cols-[2fr_1fr] sm:p-6"
      >
        <div className="space-y-2">
          <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">Recommended action</h2>
          <OutcomeBadge outcome={action.outcome} />
          <p className="text-slate-800">{action.recommendedAction}</p>
        </div>
        <div className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">Correction destination</h2>
            <p className="text-slate-800">{action.destination}</p>
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold tracking-wide text-slate-500 uppercase">Status</p>
            {action.outcome === "correction" ? (
              <StatusPill status={action.status} />
            ) : (
              <p className="text-sm text-slate-600">No draft needed</p>
            )}
          </div>
        </div>
        {action.outcome === "correction" && latestDraft && (
          <div className="space-y-4 sm:col-span-2">
            <Button asChild size="lg">
              <Link href={`/action/${action.id}/draft`}>
                <PenLine aria-hidden="true" />
                {firstLook ? "Generate draft" : "Open draft"}
              </Link>
            </Button>
            <FormatPicker actionId={action.id} current={latestDraft.format ?? "page_section"} disabled={action.status === "Published"} />
          </div>
        )}
      </section>

      {action.citedListings && action.citedListings.length > 0 && (
        <section aria-labelledby="listings-title" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 id="listings-title" className="text-lg font-semibold text-slate-900">
            Ask to be included in these roundups or listings
          </h2>
          <p className="text-sm text-slate-600">The websites AI cited most often when it answered this question without naming {brand.name}.</p>
          <ul className="divide-y divide-slate-100">
            {action.citedListings.map((l) => (
              <li key={l.domain} className="flex items-center justify-between gap-3 py-2 text-sm">
                {l.href ? (
                  <a href={l.href} target="_blank" rel="noopener noreferrer nofollow" className="font-medium text-indigo-700 underline underline-offset-2">
                    {l.domain}
                  </a>
                ) : (
                  <span className="font-medium text-slate-800">{l.domain}</span>
                )}
                <span className="shrink-0 text-slate-600">
                  Cited in {l.answers} {l.answers === 1 ? "answer" : "answers"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white shadow-sm p-5 sm:p-6">
        <FindingFeedback auditId={issue.auditId} findingId={issue.id} kind="issue" initial={feedbackMap[issue.id]} />
        <Field label="Evidence">
          <div className="space-y-4">
            {fromCoverage ? (
              <p className="rounded-lg border-l-4 border-slate-300 bg-slate-50 px-3 py-2 text-slate-800">{issue.evidenceExcerpt}</p>
            ) : (
              <p className="text-sm text-slate-600">
                Seen in {evidence.length} {evidence.length === 1 ? "answer" : "answers"}.
              </p>
            )}
            {issue.kind === "coverage_gap" && !fromCoverage && (
              <p className="text-sm text-slate-700">
                <span className="font-medium">Left out: </span>
                {issue.observedIssue.replace(/^AI answers leave out “(.*)”$/, "$1")}
              </p>
            )}
            {firstEvidence && issue.kind !== "coverage_gap" && (
              <EvidenceQuote
                quote={firstEvidence.quote}
                attribution={`Run ${firstEvidence.run.runNumber} · AI answer to: “${firstEvidence.run.promptText}”`}
                sources={firstEvidence.run.rawCitations}
                formatted
                visibilityGap={issue.kind === "visibility_gap"}
                namedInstead={issue.kind === "visibility_gap" ? namedBrandsOf(firstEvidence.run) : undefined}
              />
            )}
            {moreEvidence.length > 0 && issue.kind !== "coverage_gap" && (
              <details className="group rounded-lg border">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-3 text-sm font-medium text-slate-700 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
                  Show {moreEvidence.length} more {moreEvidence.length === 1 ? "answer" : "answers"}
                  <ChevronDown
                    className="size-4 text-slate-500 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <div className="space-y-4 border-t p-3">
                  {moreEvidence.map((e) => (
                    <EvidenceQuote
                      key={`${e.run.id}-${e.quote.slice(0, 20)}`}
                      quote={e.quote}
                      attribution={`Run ${e.run.runNumber} · AI answer to: “${e.run.promptText}”`}
                      sources={e.run.rawCitations}
                      formatted
                      visibilityGap={issue.kind === "visibility_gap"}
                      namedInstead={issue.kind === "visibility_gap" ? namedBrandsOf(e.run) : undefined}
                    />
                  ))}
                </div>
              </details>
            )}
            {fact && (
              <p className="rounded-lg border border-dashed p-3 text-sm text-slate-700">
                <span className="font-medium">Your confirmed fact: </span>
                {fact.value}.{" "}
                {factHref && (
                  <a
                    href={factHref}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="text-indigo-600 hover:underline"
                  >
                    Source
                  </a>
                )}
              </p>
            )}
          </div>
        </Field>

        <Field label="Priority">
          <dl className={effort ? "grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3" : "grid grid-cols-3 gap-2 sm:gap-3"}>
            <div className="rounded-lg bg-slate-50 p-3">
              <dt className="text-sm text-slate-500">Buyer relevance</dt>
              <dd className="font-mono text-2xl font-semibold">
                {issue.relevance}
                <span className="text-base font-normal text-slate-500"> of 3</span>
              </dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <dt className="text-sm text-slate-500">Business impact</dt>
              <dd className="font-mono text-2xl font-semibold">
                {issue.impact}
                <span className="text-base font-normal text-slate-500"> of 3</span>
              </dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <dt className="text-sm text-slate-500">Evidence strength</dt>
              <dd className="text-2xl font-semibold">
                {STRENGTH_LABELS[issue.evidenceStrength]} <EvidenceRuleTip rule={EVIDENCE_RULE} />
              </dd>
            </div>
            {effort && (
              <div className="rounded-lg bg-slate-50 p-3">
                <dt className="text-sm text-slate-500">Effort</dt>
                <dd className="text-2xl font-semibold">
                  {EFFORT_LABELS[effort]} <InfoTip label="How effort is decided">{EFFORT_RULE}</InfoTip>
                </dd>
              </div>
            )}
          </dl>
        </Field>

        <Field label="Content check">
          <p className="font-medium">{CONTENT_CHECK_LABELS[action.contentCheckResult]}</p>
          {action.contentCheckNote && action.contentCheckResult !== "not_applicable" && (
            <p className="text-sm text-slate-600">{action.contentCheckNote}</p>
          )}
        </Field>

        <Field label="Reason">{action.reason}</Field>

        <Field label="Status">
          {action.outcome === "correction" && latestDraft ? (
            <div className="space-y-1">
              <StatusPill status={action.status} />
              <p className="text-sm text-slate-600">
                {firstLook
                  ? "MarCo drafts the correction from your confirmed facts. You review, edit and approve it; nothing is published for you."
                  : `Draft revision ${latestDraft.revisionNumber}.`}
              </p>
            </div>
          ) : (
            <p className="text-slate-600">
              No draft.{" "}
              {action.outcome === "no_correction"
                ? "Nothing needs to change right now."
                : "This needs checking before anything is written."}{" "}
              MarCo only drafts content when the diagnosis shows it&apos;s needed.
            </p>
          )}
        </Field>
      </div>
    </div>
  );
}
