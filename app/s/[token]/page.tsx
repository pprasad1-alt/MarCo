import { SectionHeading } from "@/components/marco/section-heading";
import { unconfirmedNote } from "@/lib/findings";
import { BarChart3, Flag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { CalendarDays, FileText, Info, Link2Off, MessagesSquare } from "lucide-react";
import { NoticePage } from "@/components/marco/notice-page";
import { PageBand } from "@/components/marco/page-band";
import { ReportDetails } from "@/components/marco/report-layout";
import { AnswerPreviews } from "@/components/marco/answer-previews";
import { SHARE_GATED_MESSAGE } from "@/lib/gating";
import { AuditModeNote } from "@/components/marco/audit-mode-note";
import { NeedsVerificationNote } from "@/components/marco/finding-card";
import { PlainFindingCard } from "@/components/marco/plain-finding";
import { plainFromFinding } from "@/lib/plain-finding";
import { LocalDate } from "@/components/marco/local-date";
import { Logo } from "@/components/marco/logo";
import { SampleNote } from "@/components/marco/sample-note";
import { Scorecard } from "@/components/marco/scorecard";
import { Button } from "@/components/ui/button";
import { SummaryBox } from "@/components/marco/summary-box";
import { openSharedSnapshot } from "@/lib/share";
import { buildSummary } from "@/lib/summary";

export const metadata: Metadata = { title: "Shared snapshot · MarCo", robots: { index: false, follow: false } };

const UNAVAILABLE: Record<"not_found" | "revoked" | "expired", string> = {
  not_found: "This share link doesn't exist. Check that you copied the whole address.",
  revoked: "The person who shared this snapshot has turned the link off.",
  expired: "This share link has expired. Share links last 30 days.",
};

export default async function SharedSnapshotPage(props: PageProps<"/s/[token]">) {
  await connection();
  const { token } = await props.params;
  const view = await openSharedSnapshot(token);

  if (!view.ok) {
    return (
      <NoticePage
        icon={Link2Off}
        title={<>This link isn&apos;t available</>}
        actions={
          <Button asChild size="lg">
            <Link href="/">Run your own free snapshot</Link>
          </Button>
        }
      >
        <p>{UNAVAILABLE[view.reason]}</p>
      </NoticePage>
    );
  }

  const { bundle, results } = view;
  const brand = bundle.brand!;
  const isMock = bundle.runs.some((r) => r.mode === "MOCK");

  return (
    <div className="space-y-12">
      <PageBand tone="navy" icon={FileText} eyebrow="Shared snapshot" title={`How AI describes ${brand.name}`}>
        <ReportDetails
          onDark
          items={[
            { icon: MessagesSquare, text: `Based on ${bundle.runs.length} AI answers` },
            { icon: CalendarDays, text: <LocalDate iso={bundle.audit.createdAt} />, srLabel: "Date" },
          ]}
        />
      </PageBand>
      <header className="space-y-3">
        {isMock ? (
          <SampleNote>Sample results for {brand.name}, a fictional company. No real audit was run.</SampleNote>
        ) : (
          <AuditModeNote mode={bundle.audit.mode} brandName={brand.name} />
        )}
        <p className="flex items-start gap-2 text-sm text-slate-600">
          <Info className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden="true" />
          {unconfirmedNote(brand.name)} A missing mention is a gap, not an error.
        </p>
      </header>

      <SummaryBox summary={buildSummary(results, { assistant: "Gemini", confirmed: false, company: brand.name })} />

      <section className="space-y-4" aria-labelledby="scorecard">
        <SectionHeading id="scorecard" icon={BarChart3}>
          Scorecard
        </SectionHeading>
        <Scorecard plain={results.plain} competitors={results.competitors} company={brand.name} />
      </section>

      <section className="space-y-4" aria-labelledby="top-findings">
        <SectionHeading id="top-findings" icon={Flag}>
          Top findings
        </SectionHeading>
        {results.topFindings.length > 0 ? (
          <div className="grid gap-4">
            {results.topFindings.map((f) => (
              <PlainFindingCard
                key={f.id}
                point={plainFromFinding(f, { assistant: "Gemini", brand: brand.name, company: brand.name })}
                potential={f.potential}
                websiteLabel={`${brand.name}${/s$/i.test(brand.name) ? "'" : "'s"} website says`}
                extraDetails={f.needsVerification ? <NeedsVerificationNote /> : undefined}
              />
            ))}
          </div>
        ) : (
          <p className="rounded-2xl border border-slate-200 bg-white shadow-sm p-6 text-slate-600">No issues showed up in this sample of answers.</p>
        )}
      </section>

      {/* Share links always show the gated version: questions with short previews, no claim checks. */}
      <AnswerPreviews answers={results.answers} message={SHARE_GATED_MESSAGE} />

      <section className="space-y-4 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-3">
          <Logo />
          <span className="text-sm text-slate-600">Made with MarCo</span>
        </div>
        <p className="text-slate-600">
          See how AI assistants describe your company, what they get wrong or leave out, and what to fix first.
        </p>
        <Button asChild size="lg">
          <Link href="/">Run your own free snapshot</Link>
        </Button>
      </section>
    </div>
  );
}
