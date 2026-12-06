import { SectionHeading } from "@/components/marco/section-heading";
import { MessagesSquare } from "lucide-react";
import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import { previewOf } from "@/lib/live-progress";
import type { AnswerView } from "@/lib/results";
import { FOCUS_AREA_LABELS } from "@/lib/types";

/** The message shown where full answers would be, until facts are confirmed. */
export const GATED_MESSAGE = "Confirm your facts to see every answer and have each finding checked against facts you confirmed.";

/**
 * The questions asked, each with a 2-line preview of the answer and no claim checks.
 * Shown on a snapshot before facts are confirmed, and always on share links.
 */
export function AnswerPreviews({ answers, action, message = GATED_MESSAGE }: { answers: AnswerView[]; action?: ReactNode; message?: string }) {
  return (
    <section aria-labelledby="all-answers" className="space-y-4">
      <div className="space-y-1">
        <SectionHeading id="all-answers" icon={MessagesSquare}>
          The {answers.length} questions we asked
        </SectionHeading>
        <p className="text-sm text-slate-500">A short preview of each AI answer.</p>
      </div>
      <ol className="space-y-3">
        {answers.map(({ run, prompt }, i) => (
          <li key={run.id} className="space-y-1.5 rounded-2xl border border-slate-200 bg-white shadow-sm p-4 sm:p-5">
            <p className="text-sm text-slate-500">
              Question {i + 1} · {FOCUS_AREA_LABELS[prompt.focusArea]} ·{" "}
              {prompt.type === "discovery" ? "Discovery (doesn't name you)" : "About your company"}
            </p>
            <h3 className="font-semibold text-slate-900">{run.promptText}</h3>
            <p className="line-clamp-2 text-slate-700" data-answer-preview>
              {previewOf(run.answer ?? "", 400)}
            </p>
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-start gap-2 text-sm text-slate-700">
          <Lock className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden="true" />
          {message}
        </p>
        {action}
      </div>
    </section>
  );
}
