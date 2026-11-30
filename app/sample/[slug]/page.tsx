import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CircleAlert, Eye, EyeOff, FlaskConical, Globe, Info, UserRound } from "lucide-react";
import { AnswersList } from "@/components/marco/answers-list";
import { FindingBadge } from "@/components/marco/finding-badge";
import { FindingCard } from "@/components/marco/finding-card";
import { Scorecard } from "@/components/marco/scorecard";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { loadSample } from "@/lib/sample-registry";
import type { AssistantReport, SideBySideRow } from "@/lib/samples";
import { ASSISTANTS, ASSISTANT_LABELS } from "@/lib/samples";
import { FOCUS_AREA_LABELS, type FindingKind } from "@/lib/types";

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

  return (
    <div className="space-y-12">
      <header className="space-y-4">
        <p className="text-sm font-medium text-indigo-600">Sample report</p>
        <h1 className="text-3xl font-semibold tracking-tight">How AI assistants describe {sample.company.name}</h1>
        <p
          role="note"
          className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700"
        >
          <UserRound className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden="true" />
          <span>
            Sample report. Answers collected manually from the ChatGPT, Claude and Gemini apps on {date}. MarCo&apos;s
            live audit currently uses Gemini; ChatGPT and Claude are on the roadmap.
          </span>
        </p>
        {sample.isExample && (
          <p className="flex items-start gap-1.5 text-sm text-slate-500">
            <FlaskConical className="mt-0.5 size-4 shrink-0 text-yellow-700" aria-hidden="true" />
            <span>
              Example data: {sample.company.name} is a fictional company, and these answers were written to show the
              format. Replace them with real collected answers.
            </span>
          </p>
        )}
        <p className="text-sm text-slate-500">
          {sample.questions.length} questions, asked once in each app · collected by {sample.collectedBy} ·{" "}
          <span className="break-all">{sample.company.url}</span>
        </p>
        <p className="flex items-start gap-2 text-sm text-slate-600">
          <Info className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden="true" />
          Each assistant is measured on its own; there is no combined score. Findings are potential unless they rely on
          a fact the company confirmed. A missing mention is a gap, not an error.
        </p>
        {found.analysisProblem && (
          <p role="alert" className="flex items-start gap-2 text-sm text-red-700">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {found.analysisProblem} Claims are shown as not checked.
          </p>
        )}
      </header>

      <SideBySide rows={sideBySide} />

      <section className="space-y-4" aria-labelledby="by-assistant">
        <div className="space-y-1">
          <h2 id="by-assistant" className="text-xl font-semibold tracking-tight">
            Results by assistant
          </h2>
          <p className="text-sm text-slate-500">Each tab has its own scorecard, findings and answers.</p>
        </div>
        <Tabs defaultValue="gemini" className="gap-6">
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

      <section className="space-y-3 rounded-xl border bg-slate-50 p-6">
        <h2 className="text-xl font-semibold tracking-tight">See it for your company</h2>
        <p className="text-slate-600">
          MarCo&apos;s free snapshot asks Gemini 5 buyer questions about your market and your company, and shows what it
          gets right, wrong or leaves out.
        </p>
        <Button asChild size="lg">
          <Link href="/">Run a free snapshot</Link>
        </Button>
      </section>
    </div>
  );
}

function uniqueKinds(kinds: { kind: FindingKind; potential: boolean }[]) {
  const seen = new Map<FindingKind, boolean>();
  for (const k of kinds) if (!seen.has(k.kind)) seen.set(k.kind, k.potential);
  return [...seen].map(([kind, potential]) => ({ kind, potential }));
}

function Mention({ row, assistant }: { row: SideBySideRow; assistant: (typeof ASSISTANTS)[number] }) {
  const cell = row.cells[assistant];
  if (row.question.type !== "discovery") return <span className="text-sm text-slate-500">Asked by name</span>;
  return cell.mentioned ? (
    <span className="inline-flex items-center gap-1.5 text-sm text-slate-800">
      <Eye className="size-4 text-green-700" aria-hidden="true" />
      Mentioned
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-sm text-slate-800">
      <EyeOff className="size-4 text-blue-700" aria-hidden="true" />
      Not mentioned
    </span>
  );
}

function Badges({ row, assistant }: { row: SideBySideRow; assistant: (typeof ASSISTANTS)[number] }) {
  const cell = row.cells[assistant];
  const kinds = uniqueKinds(cell.kinds);
  return (
    <div className="flex flex-wrap gap-1.5">
      {kinds.map((k) => (
        <FindingBadge key={k.kind} kind={k.kind} potential={k.potential} />
      ))}
      {!cell.checked && <span className="text-xs text-slate-500">Claims not checked yet</span>}
      {cell.checked && kinds.length === 0 && <span className="text-xs text-slate-500">No findings</span>}
    </div>
  );
}

/** For each question: did each assistant mention the brand, and which findings it had (badges only). */
function SideBySide({ rows }: { rows: SideBySideRow[] }) {
  return (
    <section className="space-y-4" aria-labelledby="side-by-side">
      <div className="space-y-1">
        <h2 id="side-by-side" className="text-xl font-semibold tracking-tight">
          Side by side
        </h2>
        <p className="text-sm text-slate-500">The same questions in each app. Details are in each assistant&apos;s tab below.</p>
      </div>

      {/* Desktop: a table. */}
      <div className="hidden overflow-hidden rounded-xl border md:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th scope="col" className="w-[34%] p-3 font-medium">
                Question
              </th>
              {ASSISTANTS.map((a) => (
                <th key={a} scope="col" className="p-3 font-medium">
                  {ASSISTANT_LABELS[a]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.question.id} className="border-t align-top">
                <th scope="row" className="p-3 font-normal">
                  <span className="block font-medium text-slate-900">{row.question.text}</span>
                  <span className="text-slate-500">{FOCUS_AREA_LABELS[row.question.focusArea]}</span>
                </th>
                {ASSISTANTS.map((a) => (
                  <td key={a} className="space-y-2 p-3">
                    <Mention row={row} assistant={a} />
                    <Badges row={row} assistant={a} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phone: one card per question. */}
      <ol className="space-y-3 md:hidden">
        {rows.map((row) => (
          <li key={row.question.id} className="space-y-3 rounded-xl border p-4">
            <div>
              <p className="font-medium text-slate-900">{row.question.text}</p>
              <p className="text-sm text-slate-500">{FOCUS_AREA_LABELS[row.question.focusArea]}</p>
            </div>
            <dl className="space-y-3">
              {ASSISTANTS.map((a) => (
                <div key={a} className="space-y-1.5 border-t pt-3">
                  <dt className="text-sm font-medium text-slate-700">{ASSISTANT_LABELS[a]}</dt>
                  <dd className="space-y-1.5">
                    <Mention row={row} assistant={a} />
                    <Badges row={row} assistant={a} />
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ol>
    </section>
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
