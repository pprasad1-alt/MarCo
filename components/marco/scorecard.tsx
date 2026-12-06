import { InfoTip } from "@/components/marco/info-tip";
import { FINDING_STYLES } from "@/lib/findings";
import type { CompetitorMention, PlainScorecard } from "@/lib/scorecard";
import { scorecardQuestions, type ScorecardQuestion } from "@/lib/scorecard-questions";
import { cn } from "@/lib/utils";

/** Who was named in discovery answers, one row each, with the brand on the same list. */
export function CompetitorList({ rows, company }: { rows: CompetitorMention[]; company: string }) {
  if (rows.length === 0) return null;
  const total = rows.find((r) => r.isBrand)?.total ?? rows[0].total;
  const named = rows.some((r) => r.named);
  return (
    <div className="card-lift space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-slate-700">{named ? "Named most often" : "Who AI named"}</p>
        <InfoTip label="How 'Who AI named' is counted">
          In {total} discovery answers that don&apos;t name {company}.{" "}
          {named
            ? "No competitors are confirmed yet, so this lists the 5 brands the answers named most often."
            : "A competitor named in the question itself isn't counted for that answer."}
        </InfoTip>
      </div>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.name} className="space-y-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className={r.isBrand ? "font-semibold text-slate-900" : "text-slate-700"}>
                {r.name}
              </span>
              <span className="font-mono font-semibold text-slate-800">
                {r.count} of {r.total}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-100" aria-hidden="true">
              <div
                className={r.isBrand ? "h-1.5 rounded-full bg-indigo-600" : "h-1.5 rounded-full bg-slate-400"}
                style={{ width: `${r.total ? (r.count / r.total) * 100 : 0}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function QuestionTile({ q, level }: { q: ScorecardQuestion; level: 3 | 4 }) {
  const H = level === 3 ? "h3" : "h4";
  const edge = q.tone === "neutral" ? "border-l-slate-300" : FINDING_STYLES[q.tone].edge;
  return (
    <div className={cn("card-lift flex flex-col gap-2 rounded-2xl border border-l-[3px] border-slate-200 bg-white p-5 shadow-sm", edge)}>
      <div className="flex items-start justify-between gap-2">
        <H className="text-sm font-semibold text-slate-800">{q.question}</H>
        <InfoTip label={`How "${q.question}" is counted`}>{q.tip}</InfoTip>
      </div>
      <p className="font-mono text-3xl font-bold tracking-tight text-slate-900">
        {q.value}
        {q.rate !== null && <span className="ml-2 text-sm font-medium text-slate-500">{q.rate}%</span>}
      </p>
      <p className="text-sm text-slate-700">{q.answer}</p>
      {q.detail && <p className="text-sm font-medium text-slate-700">{q.detail}</p>}
    </div>
  );
}

/** Four plain questions, each with a plain answer and its count. Separate measures, never a combined score. */
export function Scorecard({
  plain,
  competitors = [],
  company,
  level = 3,
}: {
  plain: PlainScorecard;
  competitors?: CompetitorMention[];
  company: string;
  /** Heading level of each question (4 when the scorecard sits under an h3, as in the sample's tabs). */
  level?: 3 | 4;
}) {
  return (
    <div className="space-y-4">
      <div className="print-two-col grid items-stretch gap-4 sm:grid-cols-2">
        {scorecardQuestions(plain, company).map((q) => (
          <QuestionTile key={q.id} q={q} level={level} />
        ))}
      </div>
      <CompetitorList rows={competitors} company={company} />
    </div>
  );
}
