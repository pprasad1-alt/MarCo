import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Bot, CalendarDays, CircleAlert, Cpu, Globe, Info, Link2, MessagesSquare } from "lucide-react";
import { AnswersList } from "@/components/marco/answers-list";
import { CopyLinkButton } from "@/components/marco/copy-link-button";
import { FindingCard } from "@/components/marco/finding-card";
import { PrintButton } from "@/components/marco/print-button";
import { ReportLayout } from "@/components/marco/report-layout";
import { Scorecard } from "@/components/marco/scorecard";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { loadSample } from "@/lib/sample-registry";
import { overviewRows } from "@/lib/overview";
import type { AssistantReport } from "@/lib/samples";
import { buildSampleSummary } from "@/lib/summary";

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
    ? "Findings rely on facts the company confirmed where marked, and a missing mention is a gap, not an error."
    : `Findings are potential because ${sample.company.name} hasn't confirmed its facts, and a missing mention is a gap, not an error.`;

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
      summary={buildSampleSummary(
        assistants.map((a) => ({ label: a.label, results: a.results })),
        sample.company.name,
      )}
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
      <section className="space-y-4" aria-labelledby="by-assistant">
        <div className="space-y-1">
          <h2 id="by-assistant" className="text-xl font-semibold tracking-tight">
            Results by assistant
          </h2>
          <p className="text-sm text-slate-500">Each tab has its own scorecard, findings and answers. There is no combined score.</p>
        </div>
        <Tabs defaultValue={assistants[0]?.assistant ?? "gemini"} className="gap-6">
          <TabsList className="w-full sm:w-fit">
            {assistants.map((a) => (
              <TabsTrigger key={a.assistant} value={a.assistant} className="px-4">
                {a.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {assistants.map((a) => (
            <TabsContent key={a.assistant} value={a.assistant}>
              <AssistantTab report={a} brandName={sample.company.name} date={date} />
            </TabsContent>
          ))}
        </Tabs>
      </section>
    </ReportLayout>
  );
}

function AssistantTab({ report, brandName, date }: { report: AssistantReport; brandName: string; date: string }) {
  const { results } = report;
  const notChecked = report.totalAnswers - report.checkedAnswers;
  return (
    <div className="space-y-10">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
        <span>{report.appName}</span>
        <span>Model shown: {report.modelShown}</span>
        <span className="inline-flex items-center gap-1">
          <Globe className="size-4" aria-hidden="true" />
          Web search {report.webSearchOn ? "on" : "off"}
        </span>
      </p>
      {notChecked > 0 && (
        <p className="flex items-start gap-2 text-sm text-slate-600">
          <Info className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden="true" />
          Claims in {notChecked} of {report.totalAnswers} answers haven&apos;t been checked against the facts yet, so
          only mentions and visibility gaps are shown for them.
        </p>
      )}

      <section className="space-y-4">
        <h3 className="text-lg font-semibold tracking-tight">{report.label} scorecard</h3>
        <Scorecard metrics={results.scorecard} competitors={results.competitors} />
      </section>

      <section className="space-y-4">
        <h3 className="text-lg font-semibold tracking-tight">Top findings in {report.label}&apos;s answers</h3>
        {results.topFindings.length > 0 ? (
          <div className="grid gap-4">
            {results.topFindings.map((f) => (
              <FindingCard key={f.id} finding={f} />
            ))}
          </div>
        ) : (
          <p className="rounded-xl border p-6 text-slate-600">No issues showed up in these answers.</p>
        )}
      </section>

      <AnswersList
        answers={results.answers}
        brandName={brandName}
        title={`All ${results.answers.length} ${report.label} answers`}
        manualNote={`Collected manually · ${date}`}
        screenshots={report.screenshots}
      />
    </div>
  );
}
