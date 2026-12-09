import { CrawlSection } from "@/components/marco/crawl-section";
import { unconfirmedNote } from "@/lib/findings";
import { SectionHeading } from "@/components/marco/section-heading";
import { BarChart3, Flag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CalendarDays, Cpu, FlaskConical, Globe, Link2, MessagesSquare, Search, TriangleAlert } from "lucide-react";
import { ReportLayout } from "@/components/marco/report-layout";
import { MODE_COPY } from "@/lib/mode";
import { overviewRows } from "@/lib/overview";
import { AnswerPreviews } from "@/components/marco/answer-previews";
import { snapshotAnswersGated } from "@/lib/gating";
import { AnswersList } from "@/components/marco/answers-list";
import { NeedsVerificationNote } from "@/components/marco/finding-card";
import { FindingFeedback } from "@/components/marco/finding-feedback";
import { PlainFindingCard } from "@/components/marco/plain-finding";
import { plainFromFinding } from "@/lib/plain-finding";
import { JourneySteps } from "@/components/marco/journey-steps";
import { Scorecard } from "@/components/marco/scorecard";
import { Button } from "@/components/ui/button";
import { buildSnapshotResults } from "@/lib/results";
import { LocalDate } from "@/components/marco/local-date";
import { BackupLabel } from "@/components/marco/backup-label";
import { SaveBackupButton } from "@/components/marco/backup-controls";
import { CostSummaryBox } from "@/components/marco/cost-summary";
import { EmailReportButton } from "@/components/marco/email-report";
import { browserSavedTip } from "@/components/marco/browser-saved-note";
import { PrintButton } from "@/components/marco/print-button";
import { ownsBrand } from "@/lib/access";
import { accountsOn } from "@/lib/accounts";
import { PrintHeader } from "@/components/marco/print-header";
import { ShareButton } from "@/components/marco/share-button";
import { DeleteDataButton } from "@/components/marco/delete-data-button";
import { emailConfig } from "@/lib/email";
import { feedbackByFinding } from "@/lib/feedback";
import { buildSummary } from "@/lib/summary";
import { MOCK_FIXTURE } from "@/lib/mock";
import { getSnapshotBundle } from "@/lib/store";
import { NoAccess } from "@/components/marco/no-access";
import { guardPage } from "@/lib/guard";

export const metadata: Metadata = { title: "Your free snapshot · MarCo", robots: { index: false, follow: false } };

export default async function SnapshotResultsPage(props: PageProps<"/snapshot/[id]/results">) {
  const { id } = await props.params;
  const guard = await guardPage({ auditId: id }, "read", `/snapshot/${id}/results`);
  if (guard.denied) return <NoAccess signedIn={Boolean(guard.viewer.user)} />;
  const debug = (await props.searchParams).debug === "1";
  const bundle = await getSnapshotBundle(id);
  if (!bundle?.brand) notFound();
  if (bundle.progress?.status !== "done") redirect(`/snapshot/${id}`);

  const { brand, runs } = bundle;
  const reviewed = Boolean(brand.factsReviewedAt);
  const results = buildSnapshotResults(bundle);
  // "Is this finding right?": for the signed-in owner (or an admin), not on shared samples.
  const owner = ownsBrand(brand, guard.viewer);
  const actorId = guard.viewer.actorId;
  const canFeedback = Boolean(actorId && (owner || guard.viewer.admin) && brand.visibility !== "public");
  const feedbackMap = canFeedback ? await feedbackByFinding(id, actorId!) : {};
  // Label by the mode that actually produced these answers.
  const isMock = runs.some((r) => r.mode === "MOCK");
  // Before facts are confirmed, full answers and claim checks stay locked (shared samples stay open).
  const gated = snapshotAnswersGated(brand);

  const runMode = runs[0]?.mode;
  const mode = bundle.audit.mode ?? (runMode && runMode !== "MANUAL" ? runMode : undefined);
  const modelId = runs.find((r) => r.modelId)?.modelId;
  const modeSentence =
    mode === "SIMULATION"
      ? MODE_COPY.SIMULATION.bannerText
      : mode === "GEMINI_AUDIT"
        ? "Gemini audit: answers from Gemini with Google Search grounding."
        : isMock
          ? `Mock data. Not a real audit: sample results for ${brand.name}, a fictional company (you entered ${brand.url}).`
          : "Answers from Gemini.";
  const potentialSentence = reviewed
    ? "Findings are checked against the facts you confirmed, and a missing mention is a gap, not an error."
    : unconfirmedNote(brand.name);

  return (
    <ReportLayout
      progress={<JourneySteps current="Snapshot" compact onDark />}
      printHeader={<PrintHeader title={`Free snapshot: how AI describes ${brand.name}`} mode={bundle.audit.mode} createdAt={bundle.audit.createdAt} isSample={isMock} />}
      eyebrow="Free snapshot"
      title={`How AI describes ${brand.name}`}
      details={[
        { icon: mode === "GEMINI_AUDIT" ? Search : mode === "SIMULATION" ? TriangleAlert : FlaskConical, text: mode ? MODE_COPY[mode].label : "Gemini", srLabel: "Mode" },
        ...(modelId ? [{ icon: Cpu, text: modelId, srLabel: "Model" }] : []),
        { icon: Globe, text: mode === "GEMINI_AUDIT" ? "Google Search on" : mode === "SIMULATION" ? "Web pages read by MarCo" : "No web search (sample data)" },
        { icon: CalendarDays, text: <LocalDate iso={bundle.audit.createdAt} />, srLabel: "Date" },
        { icon: MessagesSquare, text: `${runs.length} AI answers` },
        { icon: Link2, text: brand.url, srLabel: "Website" },
      ]}
      actions={
        <>
          <PrintButton size="sm" />
          {owner && <ShareButton auditId={id} size="sm" />}
          {owner && brand.visibility !== "public" && <DeleteDataButton brandId={brand.id} brandName={brand.name} />}
          {owner && guard.viewer.user && emailConfig() && <EmailReportButton auditId={id} email={guard.viewer.user.email} />}
        </>
      }
      meta={
        <>
          {bundle.audit.savedAsBackupAt && <BackupLabel ranAt={bundle.audit.createdAt} />}
          {brand.prospectAt && guard.viewer.admin && (
            <p className="text-sm text-slate-600">
              Prospect report ·{" "}
              <Link href={`/admin/prospects/${id}`} className="font-medium text-indigo-600 hover:underline">
                Open the share link and email draft
              </Link>
            </p>
          )}
        </>
      }
      note={`${modeSentence} ${potentialSentence}`}
      noteTip={owner ? browserSavedTip() : null}
      summary={buildSummary(results, { assistant: "Gemini", confirmed: reviewed })}
      overview={{ columns: [{ key: "gemini", label: "Gemini" }], rows: overviewRows([{ key: "gemini", results }], brand.name), brandName: brand.name }}
      closing={
        guard.brand.visibility === "public"
          ? {
              title: "Try the full flow",
              text: "This sample is shared and read-only. Try the rest of the flow on your own copy of it, or run a snapshot of your own company.",
              action: (
                <>
                  {brand.url === MOCK_FIXTURE.brand.url && (
                    <Button asChild size="lg">
                      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- starts a private copy; not prefetched */}
                      <a href="/sample/flowops/start">Try the full flow with this sample</a>
                    </Button>
                  )}
                  <Button asChild size="lg" variant="outline">
                    <Link href="/">Run your own free snapshot</Link>
                  </Button>
                </>
              ),
            }
          : {
              title: reviewed ? "Next: run a deep audit" : "Confirm your facts",
              text: reviewed
                ? "Your facts are confirmed. Run a deeper audit on one focus area to get a specific, evidence-backed correction you can review and publish yourself. You can also check whether your own website answers your buyers' questions."
                : "Check what MarCo read on your website, then run a deeper audit on one focus area and get a specific, evidence-backed correction you can review and publish yourself.",
              action:
                guard.viewer.user || !accountsOn() ? (
                  reviewed ? (
                    <>
                      <Button asChild size="lg" className="h-auto w-full py-3 text-center whitespace-normal sm:w-auto">
                        <Link href={`/snapshot/${id}/focus`}>Run deep audit</Link>
                      </Button>
                      <Button asChild size="lg" variant="outline" className="h-auto w-full py-3 text-center whitespace-normal sm:w-auto">
                        <Link href={`/audit/${id}/coverage`}>Check your website coverage</Link>
                      </Button>
                      <Link href={`/snapshot/${id}/facts`} className="text-sm text-indigo-700 underline underline-offset-2">
                        Review your facts
                      </Link>
                    </>
                  ) : (
                    <Button asChild size="lg" className="h-auto w-full py-3 text-center whitespace-normal sm:w-auto">
                      <Link href={`/snapshot/${id}/facts`}>Continue: confirm your facts</Link>
                    </Button>
                  )
                ) : (
                  <Button asChild size="lg" className="h-auto w-full py-3 text-center whitespace-normal sm:w-auto">
                    <Link href={`/signin?next=${encodeURIComponent(`/snapshot/${id}/facts`)}`}>
                      Create a free account to see the full audit and get your first correction
                    </Link>
                  </Button>
                ),
            }
      }
      debug={
        debug ? (
          <>
            <SaveBackupButton auditId={id} saved={Boolean(bundle.audit.savedAsBackupAt)} />
            <CostSummaryBox usage={bundle.audit.usage} />
          </>
        ) : undefined
      }
    >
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

      <section className="space-y-4" aria-labelledby="top-findings">
        <div className="space-y-1">
          <SectionHeading id="top-findings" icon={Flag}>
            Top {results.topFindings.length || ""} findings
          </SectionHeading>
          <p className="text-sm text-slate-500">
            The issues most likely to matter to buyers, with the AI&apos;s exact words.
          </p>
        </div>
        {results.topFindings.length > 0 ? (
          <div className="grid gap-4">
            {results.topFindings.map((f) => (
              <PlainFindingCard
                key={f.id}
                point={plainFromFinding(f, { assistant: "Gemini", brand: brand.name })}
                potential={f.potential}
                extraDetails={f.needsVerification ? <NeedsVerificationNote /> : undefined}
                after={canFeedback ? <FindingFeedback auditId={id} findingId={f.id} initial={feedbackMap[f.id]} /> : undefined}
              />
            ))}
          </div>
        ) : (
          <p className="rounded-2xl border border-slate-200 bg-white shadow-sm p-6 text-slate-600">
            No issues showed up in this sample of answers. That&apos;s a good sign, but a sample of {runs.length}{" "}
            answers can miss things; the deep audit checks more.
          </p>
        )}
      </section>

      {gated ? (
        <AnswerPreviews
          answers={results.answers}
          action={
            guard.viewer.user || !accountsOn() ? (
              <Button asChild size="sm" variant="outline" className="shrink-0">
                <Link href={`/snapshot/${id}/facts`}>Confirm your facts</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <AnswersList
          answers={results.answers}
          site={results.plain.site}
          brandName={brand.name}
          feedback={canFeedback ? { auditId: id, byFinding: feedbackMap } : undefined}
        />
      )}

      <CrawlSection report={bundle.audit.crawl} />
    </ReportLayout>
  );
}
