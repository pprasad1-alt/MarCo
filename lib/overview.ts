/**
 * The overview table at the top of a report: for each question and assistant, two things only.
 *  - Mention: Mentioned / Not mentioned (discovery questions) or Asked by name.
 *  - One outcome: the most important of Inaccurate, Mixed up with another brand, Partly accurate,
 *    Left something out, Accurate; plus "· N more issues" when the answer has more than one.
 * "Couldn't check" never shows here, so an answer with no errors reads as clean. A missing
 * mention is shown by the mention line, not as an outcome. Display only: built from results
 * that were already labelled.
 */
import { mentionsBrand } from "@/lib/prompts";
import type { SnapshotResults } from "@/lib/results";
import type { FindingKind, FocusArea, QuestionType } from "@/lib/types";

/** The outcomes a cell can show, most important first. Accurate only when nothing else applies. */
export const OVERVIEW_ORDER = ["inaccurate", "brand_confusion", "partly_accurate", "coverage_gap", "accurate"] as const satisfies readonly FindingKind[];
export type OverviewOutcome = (typeof OVERVIEW_ORDER)[number];

/** Kinds that count as a real issue in a cell (the "· N more issues" count). */
export const OVERVIEW_ISSUES: readonly FindingKind[] = ["inaccurate", "brand_confusion", "partly_accurate", "coverage_gap"];

export type OverviewCell = {
  /** Discovery questions: was the brand named? null for questions that name it ("Asked by name"). */
  mentioned: boolean | null;
  /** The one outcome to show; null when there is nothing to show (no issues, nothing matched yet). */
  outcome: OverviewOutcome | null;
  /** Real issues beyond the one shown. */
  moreIssues: number;
  /** False when the claims in this answer haven't been checked yet (sample without a saved reading). */
  checked: boolean;
};
export type OverviewRow = { id: string; question: string; type: QuestionType; focusArea: FocusArea; cells: Record<string, OverviewCell> };
export type OverviewColumn = { key: string; label: string };

/** The cell's outcome and how many more real issues there are. Couldn't check and Not mentioned never count. */
export function cellOutcome(findings: { kind: FindingKind }[]): { outcome: OverviewOutcome | null; moreIssues: number } {
  const outcome = OVERVIEW_ORDER.find((k) => findings.some((f) => f.kind === k)) ?? null;
  const issues = findings.filter((f) => OVERVIEW_ISSUES.includes(f.kind)).length;
  return { outcome, moreIssues: Math.max(0, issues - 1) };
}

/** One column per set of results (one for a snapshot, one per assistant for a sample). */
export function overviewRows(
  columns: { key: string; results: SnapshotResults; checked?: (questionId: string) => boolean }[],
  brandName: string,
): OverviewRow[] {
  const first = columns[0]?.results.answers ?? [];
  return first.map((a) => ({
    id: a.prompt.id,
    question: a.run.promptText,
    type: a.prompt.type,
    focusArea: a.prompt.focusArea,
    cells: Object.fromEntries(
      columns.map((c) => {
        const view = c.results.answers.find((v) => v.prompt.id === a.prompt.id);
        const mentioned = a.prompt.type === "discovery" ? mentionsBrand(view?.run.answer ?? "", brandName) : null;
        const cell: OverviewCell = {
          mentioned,
          ...cellOutcome(view?.findings ?? []),
          checked: c.checked ? c.checked(a.prompt.id) : true,
        };
        return [c.key, cell];
      }),
    ),
  }));
}
