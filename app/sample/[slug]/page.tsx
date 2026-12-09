import type { Metadata } from "next";
import { cn } from "@/lib/utils";
import { unconfirmedNote } from "@/lib/findings";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BarChart3, Bot, CalendarDays, CircleAlert, Cpu, Flag, Globe, Info, Link2, MessagesSquare } from "lucide-react";
import { InfoTip } from "@/components/marco/info-tip";
import { SectionHeading } from "@/components/marco/section-heading";
import { AnswersList } from "@/components/marco/answers-list";
import { CopyLinkButton } from "@/components/marco/copy-link-button";
import { FindingCard, FixLink } from "@/components/marco/finding-card";
import { SampleActionCards } from "@/components/marco/sample-action-cards";
import { PrintButton } from "@/components/marco/print-button";
import { ReportLayout } from "@/components/marco/report-layout";
import { Scorecard } from "@/components/marco/scorecard";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { loadSample } from "@/lib/sample-registry";
import { overviewRows } from "@/lib/overview";
import type { AssistantReport } from "@/lib/samples";
import { buildSampleSummary } from "@/lib/summary";
import { buildSampleActionCards, fixLinksByFinding, plainFindingsById, sampleSummaryLines, type PlainPoint, type SampleActionCard } from "@/lib/sample-actions";
import { PlainFindingCard } from "@/components/marco/plain-finding";

/** Pill tabs: the selected assistant is a solid indigo pill. */
const PILL_LIST = "h-auto w-full gap-1 rounded-full border border-slate-200 bg-white p-1 shadow-sm sm:w-fit";
const PILL_TRIGGER =
  "h-auto rounded-full px-5 py-2 text-slate-700 hover:text-slate-900 data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm";

export const metadata: Metadata = {
  title: "Sample report · MarCo",
  description: "How ChatGPT, Claude and Gemini describe a real B2B SaaS company, side by side, with MarCo's findings for each assistant.",
};

/** "2026-11-29" -> "29 November 2026" (a calendar date, so no time zone shift). */
function longDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export default async function SampleReportPage(props: PageProps<"/sample/[slug]">) {
  await connection();
  const { slug } = await props.params;
  const found = loadSample(slug);
  if (!found) notFound();

  if (!found.ok) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <h1 className="text-3xl font-semibold tracking-tight">This sample report can&apos;t be shown yet</h1>
        <p className="text-slate-600">The sample file has a few problems to fix first:</p>
        <pre className="rounded-lg border bg-slate-50 p-4 text-sm whitespace-pre-wrap text-slate-700">{found.error}</pre>
        <Button asChild>
          <Link href="/sample/flowops">See the example report instead</Link>
        </Button>
      </div>
    );
  }

  const { sample, assistants, sideBySide } = found.report;
  // "What to fix" (Tally sample only): built from saved findings and facts by fixed rules, no AI.
  const fixCards = buildSampleActionCards(found.report);
  const fixLinks = fixCards ? fixLinksByFinding(fixCards) : {};
  // Plain "AI said / Your website says / the problem" version of each top finding (Tally sample).
  const plain = fixCards ? plainFindingsById(fixCards) : {};
  const date = longDate(sample.collectedOn);
  const recorded = assistants.filter((a) => a.modelShown !== "Not recorded");
  const unrecorded = assistants.filter((a) => a.modelShown === "Not recorded");
  const models = [
    ...recorded.map((a) => `${a.label}: ${a.modelShown}`),
    ...(unrecorded.length ? [`${unrecorded.map((a) => a.label).join(" and ")}: not recorded`] : []),
  ].join("; ");
  const totalAnswers = assistants.reduce((n, a) => n + a.totalAnswers, 0);
  const allSearch = assistants.every((a) => a.webSearchOn);
  const confirmedAny = sample.facts.some((f) => f.confirmedByCompany);
  const first = sample.isExample
    ? `Example data: ${sample.company.name} is a fictional company, and these answers were written to show the format.`
    : `Answers collected manually from the ChatGPT, Claude and Gemini apps on ${date}; MarCo's live audit uses Gemini.`;
  const second = confirmedAny
    ? `Checked against facts ${sample.company.name} confirmed where marked, and a missing mention is a gap, not an error.`
    : unconfirmedNote(sample.company.name);

  return (
    <ReportLayout
      eyebrow="Sample report"
      title={`How AI describes ${sample.company.name}`}
      details={[
        { icon: Bot, text: assistants.map((a) => a.label).join(", "), srLabel: "Assistants" },
        { icon: Cpu, text: models, srLabel: "Models" },
        { icon: Globe, text: allSearch ? "Web search on" : "Web search on in some apps" },
        { icon: CalendarDays, text: date, srLabel: "Collected" },
        { icon: MessagesSquare, text: `${totalAnswers} AI answers` },
        { icon: Link2, text: sample.company.url, srLabel: "Website" },
      ]}
      actions={
        <>
          <PrintButton size="sm" />
          <CopyLinkButton />
        </>
      }
      meta={
        found.analysisProblem ? (
          <p role="alert" className="flex items-start gap-2 text-sm text-red-700">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {found.analysisProblem} Claims are shown as not checked.
          </p>
        ) : undefined
      }
      note={`${first} ${second}`}
      summary={
        fixCards
          ? { sentences: sampleSummaryLines(found.report, fixCards), startHereId: null }
          : buildSampleSummary(
              assistants.map((a) => ({ label: a.label, results: a.results })),
              sample.company.name,
            )
      }
      overview={{
        columns: assistants.map((a) => ({ key: a.assistant, label: a.label })),
        rows: overviewRows(
          assistants.map((a) => ({
            key: a.assistant,
            results: a.results,
            checked: (q) => sideBySide.find((r) => r.question.id === q)?.cells[a.assistant].checked ?? false,
          })),
          sample.company.name,
        ),
        brandName: sample.company.name,
      }}
      closing={{
        title: "See it for your company",
        text: `MarCo's free snapshot asks Gemini 5 buyer questions about your market and your company, and shows what it gets right, wrong or leaves out.`,
        action: (
          <Button asChild size="lg">
            <Link href="/">Run a free snapshot</Link>
          </Button>
        ),
      }}
    >
      <section className="space-y-6" aria-labelledby="by-assistant">
        <SectionHeading
          id="by-assistant"
          icon={Bot}
          aside={<InfoTip label="About results by assistant">Each tab has its own scorecard, findings and answers. There is no combined score.</InfoTip>}
        >
          Results by assistant
        </SectionHeading>
        <Tabs defaultValue={assistants[0]?.assistant ?? "gemini"} className="gap-8">
          <TabsList className={cn(PILL_LIST, "print:hidden")}>
            {assistants.map((a) => (
              <TabsTrigger key={a.assistant} value={a.assistant} className={PILL_TRIGGER}>
                {a.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {assistants.map((a) => (
            // Every tab is rendered so printing (or saving as PDF) includes all three assistants.
            <TabsContent key={a.assistant} value={a.assistant} forceMount className="data-[state=inactive]:hidden print:data-[state=inactive]:block">
              <AssistantTab
                report={a}
                brandName={sample.company.name}
                date={date}
                fixLinks={fixLinks}
                plain={plain}
                tabFix={fixCards?.find((c) => c.tabLinks.includes(a.assistant))}
              />
            </TabsContent>
          ))}
        </Tabs>
      </section>
      {fixCards && <SampleActionCards brandName={sample.company.name} cards={fixCards} />}
    </ReportLayout>
  );
}

function AssistantTab({
  report,
  brandName,
  date,
  fixLinks,
  plain,
  tabFix,
}: {
  report: AssistantReport;
  brandName: string;
  date: string;
  fixLinks: Record<string, { href: string; title: string }>;
  /** Plain version of a finding, by id: shown instead of the full finding card. */
  plain: Record<string, { point: PlainPoint; href: string }>;
  /** An action card for this assistant as a whole (e.g. "No correction recommended"). */
  tabFix?: SampleActionCard;
}) {
  const { results } = report;
  const notChecked = report.totalAnswers - report.checkedAnswers;
  return (
    <div className="space-y-12">
      <ul className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
        <li className="rounded-full border border-slate-200 bg-white px-3 py-1">{report.appName}</li>
        <li className="rounded-full border border-slate-200 bg-white px-3 py-1">Model shown: {report.modelShown}</li>
        <li className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1">
          <Globe className="size-4 text-slate-500" aria-hidden="true" />
          Web search {report.webSearchOn ? "on" : "off"}
        </li>
      </ul>
      {notChecked > 0 && (
        <p className="flex items-start gap-2 text-sm text-slate-600">
          <Info className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden="true" />
          Claims in {notChecked} of {report.totalAnswers} answers haven&apos;t been checked against the facts yet, so
          only mentions and visibility gaps are shown for them.
        </p>
      )}

      <section className="space-y-5">
        <SectionHeading icon={BarChart3} level={3}>
          {report.label} scorecard
        </SectionHeading>
        <Scorecard plain={results.plain} competitors={results.competitors} company={brandName} level={4} />
      </section>

      <section className="space-y-5">
        <SectionHeading icon={Flag} level={3}>
          Top findings in {report.label}&apos;s answers
        </SectionHeading>
        {tabFix && <FixLink href={`#${tabFix.id}`} title={tabFix.title} />}
        {results.topFindings.length > 0 ? (
          <div className="grid gap-4">
            {results.topFindings.map((f) => (
              plain[f.id] ? (
                <PlainFindingCard key={f.id} point={plain[f.id].point} fixHref={plain[f.id].href} />
              ) : (
                <FindingCard key={f.id} finding={f} fixLink={fixLinks[f.id]} />
              )
            ))}
          </div>
        ) : (
          <p className="rounded-2xl border border-slate-200 bg-white p-6 text-slate-600 shadow-sm">No issues showed up in these answers.</p>
        )}
      </section>

      <AnswersList
        answers={results.answers}
        site={results.plain.site}
        brandName={brandName}
        title={`All ${results.answers.length} ${report.label} answers`}
        manualNote={`Collected manually · ${date}`}
        fixLinks={fixLinks}
      />
    </div>
  );
}
