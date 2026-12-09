import { SectionHeading } from "@/components/marco/section-heading";
import { FixSummary } from "@/components/marco/fix-summary";
import { CardDetails } from "@/components/marco/card-details";
import { ClaritySection, homepageHasOrganization } from "@/components/marco/clarity-section";
import { BarChart3, History, ListOrdered } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowRight, RotateCw, TriangleAlert } from "lucide-react";
import { AnswersList } from "@/components/marco/answers-list";
import { ComparisonView } from "@/components/marco/comparison-view";
import { FindingFeedback } from "@/components/marco/finding-feedback";
import { InfoTip } from "@/components/marco/info-tip";
import { browserSavedTip } from "@/components/marco/browser-saved-note";
import { PrintButton } from "@/components/marco/print-button";
import { DeleteDataButton } from "@/components/marco/delete-data-button";
import { PrintHeader } from "@/components/marco/print-header";
import { SummaryBox } from "@/components/marco/summary-box";
import { buildSummary } from "@/lib/summary";
import { feedbackByFinding } from "@/lib/feedback";
import type { FeedbackReason } from "@/lib/types";
import { FindingBadge } from "@/components/marco/finding-badge";
import { JourneySteps } from "@/components/marco/journey-steps";
import { PageBand } from "@/components/marco/page-band";
import { cn } from "@/lib/utils";
import { FINDING_STYLES } from "@/lib/findings";
import { ReportDetails } from "@/components/marco/report-layout";
import { Building2, CalendarDays, FileText, MessagesSquare } from "lucide-react";
import { Scorecard } from "@/components/marco/scorecard";
import { OutcomeBadge } from "@/components/marco/outcome-badge";
import { SourcesCited } from "@/components/marco/evidence-quote";
import { NeedsVerificationNote } from "@/components/marco/finding-card";
import { PlainPair } from "@/components/marco/plain-finding";
import { plainFromFinding, whyItMatters, type PlainPoint } from "@/lib/plain-finding";
import { namesFromLayout } from "@/lib/named-brands";
import { mentionsBrand } from "@/lib/prompts";
import { CONTENT_CHECK_LABELS } from "@/lib/findings";
import { StatusPill } from "@/components/marco/status-pill";
import { Button } from "@/components/ui/button";
import { STRENGTH_LABELS } from "@/lib/findings";
import { compareAudits } from "@/lib/compare";
import { buildSnapshotResults, staleIssueIds } from "@/lib/results";
import { bundleFrom, readStore } from "@/lib/store";
import { LocalDate } from "@/components/marco/local-date";
import { AuditModeNote } from "@/components/marco/audit-mode-note";
import { BackupLabel } from "@/components/marco/backup-label";
import { SaveBackupButton } from "@/components/marco/backup-controls";
import { CostSummaryBox } from "@/components/marco/cost-summary";
import { FOCUS_AREA_LABELS, type Action, type Issue, type RawCitation } from "@/lib/types";
import { NoAccess } from "@/components/marco/no-access";
import { EvidenceRuleTip } from "@/components/marco/info-tip";
import { guardPage } from "@/lib/guard";
import { EFFORT_LABELS, EFFORT_RULE, EVIDENCE_RULE, effortFor } from "@/lib/priority";

export const metadata: Metadata = { title: "Deep audit report · MarCo", robots: { index: false, follow: false } };

type IssueView = {
  issue: Issue;
  action: Action;
  question: string;
  seenIn: string;
  sources: RawCitation[];
  needsVerification: boolean;
  /** What AI said, what the website says and the problem, in plain words. */
  point: PlainPoint;
  why: string;
};

/** One issue: the plain problem, AI said / your website says, the fix and why it matters; the rest folded away. */
function IssueCard({
  view,
  primary,
  stale,
  rank,
  feedback,
  readOnly,
}: {
  view: IssueView;
  primary: boolean;
  stale: boolean;
  rank: number;
  readOnly: boolean;
  feedback?: { verdict: "yes" | "no"; reason: FeedbackReason | null };
}) {
  const { issue, action, point } = view;
  const effort = effortFor(action);
  return (
    <article
      id={`finding-${issue.id}`}
      className={cn("scroll-mt-20 space-y-4 rounded-2xl border border-l-[3px] bg-white p-5 shadow-sm sm:p-6", FINDING_STYLES[issue.kind].edge)}
    >
      <div className="flex items-start gap-3">
        <span className="font-mono text-lg font-bold text-slate-500" aria-label={`Priority rank ${rank}`}>
          {rank}
        </span>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-lg font-semibold text-slate-900">{point.problem}</h3>
            {action.outcome === "correction" && <StatusPill status={action.status} />}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FindingBadge kind={issue.kind} />
            <OutcomeBadge outcome={action.outcome} />
          </div>
        </div>
      </div>
      <PlainPair point={point} />
      <div className="space-y-2 text-slate-800">
        <p>
          <span className="font-semibold">The fix:</span> {action.recommendedAction}
        </p>
        <p>
          <span className="font-semibold">Why it matters:</span> {view.why}
        </p>
      </div>
      {stale && (
        <p className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          The fact behind this finding changed after this audit. Run a re-audit to check it again.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant={primary ? "default" : "outline"}>
          <Link href={`/action/${action.id}`}>
            {action.outcome === "correction" ? "Open action card and draft" : "Open action card"} <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
      <CardDetails summary="More details">
        <p className="text-sm text-slate-600">
          Question: “{view.question}” · {view.seenIn}
        </p>
        {view.needsVerification && <NeedsVerificationNote />}
        {action.contentCheckNote && action.contentCheckResult !== "not_applicable" && (
          <p className="text-sm text-slate-700">
            <span className="font-medium">Content check: </span>
            {CONTENT_CHECK_LABELS[action.contentCheckResult]}. {action.contentCheckNote}
          </p>
        )}
        {view.sources.length > 0 ? (
          <div className="text-sm">
            <SourcesCited sources={view.sources} />
          </div>
        ) : (
          <p className="text-sm text-slate-600">Citation evidence unavailable.</p>
        )}
        <p className="text-sm text-slate-600">
          Priority: buyer relevance <span className="font-mono text-slate-800">{issue.relevance}/3</span>, business impact{" "}
          <span className="font-mono text-slate-800">{issue.impact}/3</span>, evidence:{" "}
          <span className="text-slate-800">{STRENGTH_LABELS[issue.evidenceStrength].toLowerCase()}</span> <EvidenceRuleTip rule={EVIDENCE_RULE} />
        </p>
        {effort && (
          <p className="text-sm text-slate-600">
            Effort: <span className="text-slate-800">{EFFORT_LABELS[effort]}</span> <InfoTip label="How effort is decided">{EFFORT_RULE}</InfoTip>
          </p>
        )}
        {action.outcome !== "no_correction" && (
          <p className="text-sm text-slate-700">
            <span className="font-medium">Where: </span>
            {action.destination.replace(/\.$/, "")}.
          </p>
        )}
        <p className="text-sm text-slate-700">
          <span className="font-medium">Reason: </span>
          {action.reason}
        </p>
      </CardDetails>
      {!readOnly && <FindingFeedback auditId={issue.auditId} findingId={issue.id} kind="issue" initial={feedback} />}
    </article>
  );
}

export default async function DeepReportPage(props: PageProps<"/audit/[id]/report">) {
  const { id } = await props.params;
  const guard = await guardPage({ auditId: id }, "view", `/audit/${id}/report`);
  if (guard.denied) return <NoAccess signedIn={Boolean(guard.viewer.user)} />;
  const debug = (await props.searchParams).debug === "1";
  const data = await readStore({ auditId: id });
  const bundle = bundleFrom(data, id);
  if (!bundle?.brand) notFound();
  if (bundle.audit.type === "snapshot") redirect(`/snapshot/${id}/results`);
  if (bundle.progress?.status !== "done") redirect(`/audit/${id}`);

  const { brand, runs, audit, issues, actions } = bundle;
  // Public demo backups: anyone may view; only an admin may change anything.
  const readOnly = brand.visibility === "public" && !guard.viewer.admin;
  const results = buildSnapshotResults(bundle);
  const area = audit.focusArea ? FOCUS_AREA_LABELS[audit.focusArea] : "";
  const isReaudit = audit.type === "re_audit";
  const baseline = isReaudit && audit.baselineAuditId ? bundleFrom(data, audit.baselineAuditId) : null;
  const comparison = baseline ? compareAudits(baseline, bundle) : null;
  const baselineId = isReaudit ? audit.baselineAuditId : audit.id;
  const reaudits = data.audits
    .filter((a) => a.type === "re_audit" && a.baselineAuditId === baselineId && a.id !== audit.id)
    .filter((a) => data.progress.find((p) => p.auditId === a.id)?.status === "done");
  const snapshotId = data.audits.find((a) => a.brandId === brand.id && a.type === "snapshot")?.id;
  const stale = staleIssueIds(bundle);
  const feedbackMap = await feedbackByFinding(id, guard.viewer.actorId ?? undefined);
  const isMock = runs.some((r) => r.mode === "MOCK");
  // Evidence for each issue: its question, how often it showed up, and the sources of the first answer.
  const withAction: IssueView[] = issues.flatMap((issue) => {
    const action = actions.find((a) => a.issueId === issue.id);
    if (!action) return [];
    const firstRunId =
      bundle.claims.find((c) => issue.claimIds.includes(c.id))?.auditRunId ??
      bundle.gaps.find((g) => issue.gapIds.includes(g.id))?.auditRunId;
    const firstRun = runs.find((r) => r.id === firstRunId);
    const count = new Set([
      ...bundle.claims.filter((c) => issue.claimIds.includes(c.id)).map((c) => c.auditRunId),
      ...bundle.gaps.filter((g) => issue.gapIds.includes(g.id)).map((g) => g.auditRunId),
    ]).size;
    const needsVerification = bundle.claims.some((c) => issue.claimIds.includes(c.id) && c.needsVerification);
    // The fact behind the issue (the one a claim contradicts, or the one a gap left out).
    const factId =
      bundle.claims.find((c) => issue.claimIds.includes(c.id))?.matchedFactId ?? bundle.gaps.find((g) => issue.gapIds.includes(g.id))?.expectedFactId;
    const fact = bundle.facts.find((f) => f.id === factId) ?? null;
    const focusArea = audit.focusArea ?? "product_features";
    const answer = firstRun?.answer ?? "";
    const point = plainFromFinding(
      {
        id: issue.id,
        kind: issue.kind,
        quote: issue.evidenceExcerpt,
        question: firstRun?.promptText ?? "",
        focusArea,
        citations: firstRun?.rawCitations ?? [],
        fact: fact ? { value: fact.value, sourceUrl: fact.sourceUrl } : null,
        needsVerification,
        namedInstead: issue.kind === "visibility_gap" ? namesFromLayout(answer).filter((n) => mentionsBrand(answer, n)).slice(0, 6) : undefined,
      },
      { assistant: "Gemini", brand: brand.name },
    );
    const perQuestion = issue.kind === "visibility_gap" || issue.kind === "unverifiable" || issue.kind === "brand_confusion" || issue.kind === "accurate";
    const pool = perQuestion && firstRun ? runs.filter((r) => r.promptId === firstRun.promptId).length : runs.length;
    return [
      {
        issue,
        action,
        question: firstRun?.promptText ?? "",
        seenIn: perQuestion ? `Seen in ${count} of ${pool} runs` : `Seen in ${count} of ${pool} answers`,
        sources: firstRun?.rawCitations ?? [],
        needsVerification,
        point,
        why: whyItMatters(point, focusArea, {}),
      },
    ];
  });
  const open = withAction.filter((x) => !x.issue.rejectedByUser && x.issue.kind !== "accurate");
  const allClear = withAction.filter((x) => !x.issue.rejectedByUser && x.issue.kind === "accurate");
  const dismissed = withAction.filter((x) => x.issue.rejectedByUser);
  const corrections = open.filter((x) => x.action.outcome === "correction").length;
  const primaryId = (open.find((x) => x.action.outcome === "correction") ?? open[0])?.issue.id;

  return (
    <div className="space-y-12">
      <PageBand
        tone="navy"
        icon={FileText}
        eyebrow={`${isReaudit ? "Re-audit" : "Deep audit"} · ${area}`}
        title={`${isReaudit ? "What changed" : "What to fix"}: ${area.toLowerCase()}`}
        above={
          <>
            <JourneySteps current={isReaudit ? "Re-audit" : "Fix"} compact onDark />
            <PrintHeader title={`${isReaudit ? "Re-audit" : "Deep audit"}: ${area} for ${brand.name}`} mode={audit.mode} createdAt={audit.createdAt} isSample={isMock} />
          </>
        }
      >
        <ReportDetails
          onDark
          items={[
            { icon: Building2, text: brand.name, srLabel: "Company" },
            { icon: MessagesSquare, text: `${runs.length} AI answers (5 questions, 3 runs each)` },
            { icon: CalendarDays, text: <LocalDate iso={audit.createdAt} />, srLabel: "Date" },
          ]}
        />
      </PageBand>
      <header className="space-y-3">
        <AuditModeNote mode={audit.mode ?? (isMock ? "MOCK" : undefined)} brandName={brand.name} />
        {audit.savedAsBackupAt && <BackupLabel ranAt={audit.createdAt} />}
        <p className="text-slate-600">
          Findings are checked against the facts you confirmed. {open.length} {open.length === 1 ? "issue" : "issues"}{" "}
          found, {corrections} with a recommended correction.
        </p>
        <div className="flex items-center gap-2 print:hidden">
          <PrintButton />
          {!readOnly && brand.visibility !== "public" && <DeleteDataButton brandId={brand.id} brandName={brand.name} />}
          {browserSavedTip() && <InfoTip label="Where this report is kept">{browserSavedTip()}</InfoTip>}
        </div>
      </header>

      <SummaryBox summary={{ ...buildSummary(results, { assistant: "Gemini", confirmed: true }), startHereId: open[0]?.issue.id ?? null }} />

      {comparison && baseline && (
        <ComparisonView comparison={comparison} baselineDate={baseline.audit.createdAt} />
      )}

      {reaudits.length > 0 && (
        <section className="space-y-2" aria-labelledby="history">
          <SectionHeading id="history" icon={History}>
            Audit history
          </SectionHeading>
          <ul className="space-y-1 text-sm">
            {baselineId && baselineId !== audit.id && (
              <li>
                <a href={`/audit/${baselineId}/report`} className="text-indigo-600 hover:underline">
                  Baseline deep audit
                </a>
              </li>
            )}
            {reaudits.map((a) => (
              <li key={a.id}>
                <a href={`/audit/${a.id}/report`} className="text-indigo-600 hover:underline">
                  Re-audit from{" "}
                  <LocalDate iso={a.createdAt} withTime />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-4" aria-labelledby="issues">
        <div className="space-y-1">
          <SectionHeading id="issues" icon={ListOrdered}>
            Issues, by priority
          </SectionHeading>
          <p className="text-sm text-slate-500">
            Priority combines buyer relevance, business impact and how consistently the issue showed up across runs.
          </p>
        </div>
        {open.length > 0 && (
          <FixSummary
            label="Summary of issues"
            items={open.map((v, n) => ({
              href: `#finding-${v.issue.id}`,
              number: n + 1,
              // Two issues with the same problem (e.g. not named, for two questions): add the question.
              title:
                open.filter((o) => o.point.problem === v.point.problem).length > 1
                  ? `${v.point.problem.replace(/\.$/, "")}: “${v.question}”`
                  : v.point.problem,
              outcome: v.action.outcome,
            }))}
          />
        )}
        {open.length > 0 ? (
          <div className="grid gap-4">
            {open.map((view, n) => (
              <IssueCard
                key={view.issue.id}
                view={view}
                primary={view.issue.id === primaryId}
                stale={stale.has(view.issue.id)}
                rank={n + 1}
                feedback={feedbackMap[view.issue.id]}
                readOnly={readOnly}
              />
            ))}
          </div>
        ) : (
          <p className="rounded-2xl border border-slate-200 bg-white shadow-sm p-6 text-slate-600">
            No open issues in this focus area. AI answers matched your confirmed facts, or you marked the issues as not
            relevant.
          </p>
        )}
        {allClear.length > 0 && (
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white shadow-sm p-5 sm:p-6">
            <h3 className="font-semibold text-slate-900">Questions with nothing to fix</h3>
            <ul className="space-y-3">
              {allClear.map(({ issue, action, seenIn }) => (
                <li key={issue.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <span className="space-y-1 text-sm text-slate-700">
                    <FindingBadge kind="accurate" className="mr-2" />
                    {issue.observedIssue} <span className="text-slate-500">({seenIn.replace("Seen in", "accurate in")})</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    <OutcomeBadge outcome={action.outcome} />
                    <Link href={`/action/${action.id}`} className="text-sm text-indigo-600 hover:underline">
                      Details
                    </Link>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {dismissed.length > 0 && (
          <details className="rounded-2xl border border-slate-200 bg-white shadow-sm p-4">
            <summary className="cursor-pointer text-sm font-medium text-slate-700">
              You said these aren&apos;t right ({dismissed.length})
            </summary>
            <ul className="mt-3 space-y-3">
              {dismissed.map(({ issue }) => (
                <li key={issue.id} className="flex flex-wrap items-start justify-between gap-2 text-sm text-slate-600">
                  <span>
                    {issue.observedIssue}
                    {issue.rejectionReason && (
                      <span className="block text-slate-500">Your reason: “{issue.rejectionReason}”</span>
                    )}
                  </span>
                  {!readOnly && (
                    <FindingFeedback
                      auditId={issue.auditId}
                      findingId={issue.id}
                      kind="issue"
                      compact
                      initial={feedbackMap[issue.id] ?? { verdict: "no", reason: null }}
                    />
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {!isReaudit && (
        <ClaritySection
          report={audit.clarity}
          brand={brand}
          hasOrganizationData={homepageHasOrganization(data.audits.find((a) => a.id === snapshotId)?.crawl)}
        />
      )}

      {!readOnly && (
      <section
        aria-labelledby="next-step"
        className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"
      >
        <div className="space-y-1">
          <h2 id="next-step" className="font-semibold text-slate-900">
            {isReaudit ? "Check again later" : "After you publish a correction"}
          </h2>
          <p className="text-sm text-slate-600">
            A re-audit asks the same 5 questions again and compares the answers with this baseline.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild variant="outline">
            <Link href={`/audit/${baselineId ?? audit.id}/reaudit`}>
              <RotateCw aria-hidden="true" /> {isReaudit ? "Run another re-audit" : "Re-audit"}
            </Link>
          </Button>
          <Link href={`/audit/${audit.id}/coverage`} className="text-sm text-indigo-600 hover:underline">
            Website coverage
          </Link>
          {snapshotId && (
            <a
              href={`/snapshot/${snapshotId}/facts?return=${audit.id}`}
              className="text-sm text-indigo-600 hover:underline"
            >
              Review your facts
            </a>
          )}
        </div>
      </section>
      )}

      <section className="space-y-4" aria-labelledby="scorecard">
        <div className="space-y-1">
          <SectionHeading id="scorecard" icon={BarChart3}>
            Scorecard
          </SectionHeading>
          <p className="text-sm text-slate-500">
            Separate measures, each shown as a count and a rate. There is no single overall score.
          </p>
        </div>
        <Scorecard plain={results.plain} competitors={results.competitors} company={brand.name} />
      </section>

      <AnswersList answers={results.answers} site={results.plain.site} brandName={brand.name} deep />
      {debug && (
        // Debug items (?debug=1 only), below the report.
        <div className="space-y-4 border-t pt-6 print:hidden">
          <SaveBackupButton auditId={id} saved={Boolean(audit.savedAsBackupAt)} />
          <CostSummaryBox usage={audit.usage} />
        </div>
      )}
    </div>
  );
}
