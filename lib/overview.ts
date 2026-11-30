/**
 * The overview table at the top of a report: for each question, whether the brand was
 * mentioned (discovery questions) and the single most important finding, per assistant.
 * Display only: built from results that were already labelled.
 */
import { mentionsBrand } from "@/lib/prompts";
import type { SnapshotResults } from "@/lib/results";
import type { FindingKind, FocusArea, QuestionType } from "@/lib/types";

/** Which finding a cell shows when an answer has several (accurate only if nothing else). */
export const OVERVIEW_ORDER: FindingKind[] = ["inaccurate", "brand_confusion", "coverage_gap", "unverifiable", "accurate"];

export type OverviewCell = {
  /** Discovery questions only: was the brand named? null for questions that name it. */
  mentioned: boolean | null;
  top: { kind: FindingKind; potential: boolean } | null;
  /** False when the claims in this answer haven't been checked yet (sample without a saved reading). */
  checked: boolean;
};
export type OverviewRow = { id: string; question: string; type: QuestionType; focusArea: FocusArea; cells: Record<string, OverviewCell> };
export type OverviewColumn = { key: string; label: string };

/** The most important finding among an answer's findings, by OVERVIEW_ORDER. */
export function topFinding(findings: { kind: FindingKind; potential: boolean }[]): { kind: FindingKind; potential: boolean } | null {
  for (const kind of OVERVIEW_ORDER) {
    const f = findings.find((x) => x.kind === kind);
    if (f) return { kind: f.kind, potential: f.potential };
  }
  return null;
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
        const cell: OverviewCell = {
          mentioned: a.prompt.type === "discovery" ? mentionsBrand(view?.run.answer ?? "", brandName) : null,
          top: topFinding(view?.findings ?? []),
          checked: c.checked ? c.checked(a.prompt.id) : true,
        };
        return [c.key, cell];
      }),
    ),
  }));
}
