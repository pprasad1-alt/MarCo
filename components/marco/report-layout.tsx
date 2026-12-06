/**
 * The shared layout of a report: the free snapshot and the sample report use it, so they
 * read the same way. Display only; every number comes from results already labelled.
 *
 *  1. Title, one details line, small "Download as PDF" / "Share" buttons (progress steps above, snapshot only)
 *  2. One note box (mode and honesty note, at most 2 sentences)
 *  3. Summary box
 *  4. Overview table (one column per assistant)
 *  5-7. Scorecard, top findings, all answers (passed in as children; on the sample, inside the tabs)
 *  8. Closing box with the one next step
 *  Debug items, if any, come last.
 */
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, Eye, EyeOff, FileText, Info, LayoutList } from "lucide-react";
import { InfoTip } from "@/components/marco/info-tip";
import { PageBand } from "@/components/marco/page-band";
import { SectionHeading } from "@/components/marco/section-heading";
import { FindingBadge } from "@/components/marco/finding-badge";
import { cn } from "@/lib/utils";
import { SummaryBox } from "@/components/marco/summary-box";
import type { OverviewColumn, OverviewRow } from "@/lib/overview";
import type { Summary } from "@/lib/summary";
import { FOCUS_AREA_LABELS } from "@/lib/types";

export type ReportDetail = { icon: LucideIcon; text: ReactNode; srLabel?: string };

type Props = {
  /** Compact progress steps (snapshot only). */
  progress?: ReactNode;
  /** Shown only in the printed / PDF version. */
  printHeader?: ReactNode;
  eyebrow: string;
  title: string;
  details: ReportDetail[];
  /** Small outline buttons in one row. */
  actions: ReactNode;
  /** Quiet lines under the buttons (e.g. "saved in this browser", "Saved result from…"). */
  meta?: ReactNode;
  /** The one note box: at most 2 sentences. */
  note: ReactNode;
  /** Extra detail for the note, in an info tooltip instead of a second line (e.g. "saved in this browser"). */
  noteTip?: ReactNode;
  summary: Summary;
  overview: { columns: OverviewColumn[]; rows: OverviewRow[]; brandName: string };
  children: ReactNode;
  closing: { title: string; text: ReactNode; action: ReactNode };
  debug?: ReactNode;
};

export function ReportLayout(p: Props) {
  return (
    <div className="space-y-12">
      <PageBand
        tone="navy"
        eyebrow={p.eyebrow}
        icon={FileText}
        title={p.title}
        above={
          <>
            {p.progress}
            {p.printHeader}
          </>
        }
      >
        <ReportDetails items={p.details} onDark />
      </PageBand>

      <div className="space-y-4">
        <div className="flex flex-wrap items-start gap-2 print:hidden">{p.actions}</div>
        {p.meta}
        <p role="note" className="flex items-start gap-2 text-sm text-slate-600">
          <Info className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden="true" />
          <span>
            {p.note}
            {p.noteTip && (
              <>
                {" "}
                <InfoTip label="Where this report is kept">{p.noteTip}</InfoTip>
              </>
            )}
          </span>
        </p>
      </div>

      <SummaryBox summary={p.summary} />

      <OverviewTable {...p.overview} />

      {p.children}

      <section aria-labelledby="next-step" className="reveal space-y-4 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-6 shadow-sm sm:p-8 print:hidden">
        <h2 id="next-step" className="flex items-center gap-3 text-2xl font-semibold tracking-tight text-slate-900">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <ArrowRight className="size-5" aria-hidden="true" />
          </span>
          {p.closing.title}
        </h2>
        <div className="text-slate-700">{p.closing.text}</div>
        <div className="flex flex-wrap gap-3">{p.closing.action}</div>
      </section>

      {p.debug && <div className="space-y-4 border-t pt-6 print:hidden">{p.debug}</div>}
    </div>
  );
}

/** One line of facts about the report, each with an icon. */
export function ReportDetails({ items, onDark = false }: { items: ReportDetail[]; onDark?: boolean }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-5 gap-y-2 text-sm", onDark ? "text-slate-300" : "text-slate-500")}>
      {items.map((d, i) => {
        const Icon = d.icon;
        return (
          <li key={i} className="inline-flex min-w-0 items-center gap-1.5">
            <Icon className={cn("size-4 shrink-0", onDark && "text-indigo-300")} aria-hidden="true" />
            {d.srLabel && <span className="sr-only">{d.srLabel}: </span>}
            <span className="min-w-0 [overflow-wrap:anywhere]">{d.text}</span>
          </li>
        );
      })}
    </ul>
  );
}

function MentionCell({ mentioned }: { mentioned: boolean | null }) {
  if (mentioned === null) return <span className="text-sm text-slate-500">Asked by name</span>;
  return mentioned ? (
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

function FindingCell({ cell }: { cell: OverviewRow["cells"][string] }) {
  if (!cell.checked) return <span className="text-sm text-slate-500">Claims not checked yet</span>;
  if (!cell.outcome) return <span className="text-sm text-slate-500">No issues found</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
      <FindingBadge kind={cell.outcome} />
      {cell.moreIssues > 0 && (
        <span className="whitespace-nowrap text-slate-600">
          · {cell.moreIssues} more {cell.moreIssues === 1 ? "issue" : "issues"}
        </span>
      )}
    </span>
  );
}

/** Per question: mentioned or not, and the single most important finding, per column. */
export function OverviewTable({ columns, rows }: { columns: OverviewColumn[]; rows: OverviewRow[]; brandName: string }) {
  return (
    <section className="reveal space-y-5" aria-labelledby="overview">
      <SectionHeading
        id="overview"
        icon={LayoutList}
        aside={<InfoTip label="What the overview shows">For each question and assistant: whether the company was mentioned, and the most important outcome in the answer. Claims that couldn&rsquo;t be checked are listed in the details, not here.</InfoTip>}
      >
        Overview
      </SectionHeading>

      {/* Wider screens: a table. */}
      <div className="hidden overflow-clip rounded-2xl border border-slate-200 bg-white shadow-sm md:block print:block">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-16 z-10 bg-slate-50 text-slate-600 shadow-[0_1px_0_0_var(--color-slate-200)] print:static">
            <tr>
              <th scope="col" className={columns.length > 1 ? "w-[34%] p-3 font-medium" : "w-[55%] p-3 font-medium"}>
                Question
              </th>
              {columns.map((c) => (
                <th key={c.key} scope="col" className="p-3 font-medium">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t align-top">
                <th scope="row" className="p-3 font-normal">
                  <span className="block font-medium text-slate-900">{row.question}</span>
                  <span className="text-slate-500">{FOCUS_AREA_LABELS[row.focusArea]}</span>
                </th>
                {columns.map((c) => (
                  <td key={c.key} className="space-y-2 p-3">
                    <div>
                      <MentionCell mentioned={row.cells[c.key].mentioned} />
                    </div>
                    <FindingCell cell={row.cells[c.key]} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phones: one card per question. */}
      <ol className="space-y-3 md:hidden print:hidden">
        {rows.map((row) => (
          <li key={row.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <p className="font-medium text-slate-900">{row.question}</p>
              <p className="text-sm text-slate-500">{FOCUS_AREA_LABELS[row.focusArea]}</p>
            </div>
            <dl className="space-y-3">
              {columns.map((c) => (
                <div key={c.key} className="space-y-1.5 border-t pt-3">
                  <dt className={columns.length > 1 ? "text-sm font-medium text-slate-700" : "sr-only"}>{c.label}</dt>
                  <dd className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <MentionCell mentioned={row.cells[c.key].mentioned} />
                    <FindingCell cell={row.cells[c.key]} />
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
