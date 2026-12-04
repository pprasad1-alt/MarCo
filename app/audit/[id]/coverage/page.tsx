import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowLeftRight, FileSearch, FileText, ListChecks } from "lucide-react";
import { CoverageBadge, COVERAGE_CARD_EDGE } from "@/components/marco/coverage-badge";
import { CoverageActionButton, CoverageRunner } from "@/components/marco/coverage-controls";
import { InfoTip } from "@/components/marco/info-tip";
import { JourneySteps } from "@/components/marco/journey-steps";
import { LocalDate } from "@/components/marco/local-date";
import { NoAccess } from "@/components/marco/no-access";
import { NoticePage } from "@/components/marco/notice-page";
import { PageBand } from "@/components/marco/page-band";
import { SectionHeading } from "@/components/marco/section-heading";
import { Button } from "@/components/ui/button";
import { COVERAGE_LABELS } from "@/lib/coverage";
import { guardPage } from "@/lib/guard";
import { readStore } from "@/lib/store";
import type { CoverageReport, CoverageStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Website coverage · MarCo", robots: { index: false, follow: false } };

const pathOf = (url: string) => {
  try {
    return new URL(url).pathname || "/";
  } catch {
    return url;
  }
};

function Passage({ pageUrl, quote }: { pageUrl: string; quote: string }) {
  return (
    <figure className="space-y-1">
      <blockquote className="rounded-lg border-l-4 border-slate-300 bg-slate-50 px-3 py-2 text-slate-800">“{quote}”</blockquote>
      <figcaption className="text-sm text-slate-600">
        From{" "}
        <a href={pageUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-indigo-700 underline underline-offset-2">
          {pathOf(pageUrl)}
        </a>
      </figcaption>
    </figure>
  );
}

export default async function CoveragePage(props: PageProps<"/audit/[id]/coverage">) {
  const { id } = await props.params;
  const guard = await guardPage({ auditId: id }, "write", `/audit/${id}/coverage`);
  if (guard.denied) return <NoAccess signedIn={Boolean(guard.viewer.user)} />;
  const data = await readStore({ auditId: id });
  const audit = data.audits.find((a) => a.id === id);
  const brand = audit && data.brands.find((b) => b.id === audit.brandId);
  if (!audit || !brand) notFound();
  const back = audit.type === "snapshot" ? { href: `/snapshot/${id}/results`, label: "Back to the snapshot" } : { href: `/audit/${id}/report`, label: "Back to the report" };
  const snapshotId = audit.type === "snapshot" ? id : data.audits.find((a) => a.brandId === brand.id && a.type === "snapshot")?.id;

  if (!brand.factsReviewedAt && snapshotId) {
    return (
      <NoticePage
        icon={ListChecks}
        title="Confirm your facts first"
        actions={
          <Button asChild>
            <Link href={`/snapshot/${snapshotId}/facts`}>Confirm your facts</Link>
          </Button>
        }
      >
        <p>Website coverage checks your pages against the audit&apos;s questions. It runs once you&apos;ve confirmed your facts, so any fix it suggests uses only facts you confirmed.</p>
      </NoticePage>
    );
  }
  if (!audit.questions?.length || !(data.extractionCache[brand.url]?.pages.length ?? 0)) {
    return (
      <NoticePage icon={FileSearch} title="Nothing to check yet" actions={<Button asChild variant="outline"><Link href={back.href}>{back.label}</Link></Button>}>
        <p>This audit has no saved questions or website pages to compare. Run a new snapshot to check your website coverage.</p>
      </NoticePage>
    );
  }

  const report: CoverageReport | undefined = audit.coverage;
  const done = report && report.batchesDone >= report.batches;
  const counts = (s: CoverageStatus) => report?.results.filter((r) => r.status === s).length ?? 0;
  const total = report?.results.length ?? 0;
  const firstGap = report?.results.find((r) => r.status !== "answered");

  return (
    <div className="space-y-8">
      <PageBand
        tone="navy"
        icon={FileSearch}
        eyebrow={`${brand.name} · ${audit.type === "snapshot" ? "Free snapshot" : "Deep audit"}`}
        title="Website coverage"
        above={
          <>
            <JourneySteps current={audit.type === "snapshot" ? "Confirm facts" : "Fix"} />
            <Link href={back.href} className="inline-flex items-center gap-1 text-sm text-indigo-200 hover:underline">
              <ArrowLeft className="size-4" aria-hidden="true" /> {back.label}
            </Link>
          </>
        }
      >
        <p className="text-slate-200">
          Does your own website answer the {audit.questions.length} questions this audit asked? MarCo checked the {data.extractionCache[brand.url]!.pages.length}{" "}
          pages it read.{" "}
          {report?.checkedAt && (
            <span className="text-slate-300">
              Checked <LocalDate iso={report.checkedAt} />
              {report.mode === "MOCK" ? " · Mock data" : ""}.
            </span>
          )}
        </p>
      </PageBand>

      {!done ? (
        <CoverageRunner auditId={id} />
      ) : (
        <>
          <section aria-labelledby="coverage-results" className="space-y-4">
            <SectionHeading
              id="coverage-results"
              icon={FileText}
              aside={
                <InfoTip label="What these results mean">
                  “Not found” means MarCo didn&apos;t find an answer in the pages it read, not that it&apos;s missing from your
                  whole site. Every passage shown is copied word for word from one of those pages.
                </InfoTip>
              }
            >
              Results by question
            </SectionHeading>
            <ul className="flex flex-wrap gap-2 text-sm" aria-label="Summary">
              {(["answered", "partly", "not_found", "conflicting"] as const).map((s) => (
                <li key={s} className="rounded-full border border-slate-200 bg-white px-3 py-1 text-slate-700">
                  {COVERAGE_LABELS[s]}: <span className="font-mono font-bold text-slate-900">{counts(s)}</span> of {total}
                </li>
              ))}
            </ul>
            <ol className="space-y-4">
              {report.results.map((r) => (
                <li key={r.promptId} className={cn("space-y-3 rounded-2xl border border-l-4 border-slate-200 bg-white p-5 shadow-sm sm:p-6", COVERAGE_CARD_EDGE[r.status])}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="font-semibold text-slate-900">{r.question}</h3>
                    <CoverageBadge status={r.status} />
                  </div>
                  {r.status === "conflicting" && r.conflict.length > 1 ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {r.conflict.map((p) => (
                        <Passage key={`${p.pageUrl}-${p.quote}`} {...p} />
                      ))}
                    </div>
                  ) : r.passage ? (
                    <Passage {...r.passage} />
                  ) : (
                    <p className="text-sm text-slate-600">Not found in the pages MarCo read. It may be elsewhere on your site.</p>
                  )}
                  {r.status === "partly" && r.missing && <p className="text-sm text-slate-700">Missing: {r.missing}</p>}
                  <CoverageActionButton auditId={id} promptId={r.promptId} actionId={r.actionId} primary={r.promptId === firstGap?.promptId} />
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="coverage-conflicts" className="space-y-4">
            <SectionHeading id="coverage-conflicts" icon={ArrowLeftRight}>
              Facts that differ across pages
            </SectionHeading>
            {report.conflicts.length === 0 ? (
              <p className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-700 shadow-sm">No differences found between the pages MarCo read.</p>
            ) : (
              <ul className="space-y-4">
                {report.conflicts.map((c) => (
                  <li key={c.topic} className="space-y-3 rounded-2xl border border-l-4 border-slate-200 border-l-rose-500 bg-white p-5 shadow-sm sm:p-6">
                    <h3 className="font-semibold text-slate-900">{c.topic}</h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {c.passages.map((p) => (
                        <Passage key={`${p.pageUrl}-${p.quote}`} {...p} />
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <details className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700 shadow-sm">
            <summary className="cursor-pointer font-medium">Pages MarCo read ({report.pagesRead.length})</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {report.pagesRead.map((u) => (
                <li key={u}>{u}</li>
              ))}
            </ul>
          </details>
        </>
      )}
    </div>
  );
}
