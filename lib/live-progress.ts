/**
 * What the progress screen shows while an audit runs: each question, whether it has
 * been asked, and a short preview of each answer as soon as it arrives.
 */
import { auditPlan } from "@/lib/audit";
import type { SnapshotBundle } from "@/lib/store";

export type LiveQuestion = {
  n: number;
  text: string;
  runs: number;
  /** Previews of the answers received so far (one per run), plain text. */
  answers: { runNumber: number; preview: string }[];
  state: "done" | "asking" | "next";
};

export const PREVIEW_CHARS = 220;

/** Plain-text preview: Markdown symbols and citation markers removed, cut at a word. */
export function previewOf(answer: string, max = PREVIEW_CHARS): string {
  const plain = answer
    .replace(/\s*\[\d+(?:\s*,\s*\d+)*\]/g, "")
    .replace(/[*_#>`]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= max) return plain;
  return `${plain.slice(0, plain.lastIndexOf(" ", max - 1) > 40 ? plain.lastIndexOf(" ", max - 1) : max - 1)}…`;
}

export function liveQuestions(bundle: Pick<SnapshotBundle, "audit" | "runs" | "progress">): LiveQuestion[] {
  // Snapshot questions are written from the website once it has been read: nothing to show before that.
  if (!bundle.audit.questions?.length && bundle.runs.length === 0) return [];
  const plan = auditPlan(bundle.audit);
  if (plan.length === 0) return [];
  const asking = bundle.progress?.step === "asking" && bundle.progress.status !== "done" ? bundle.progress.index : -1;
  // One entry per question, in the order asked; deep audits ask each question several times.
  const byPrompt = new Map<string, LiveQuestion>();
  plan.forEach((slot, i) => {
    let q = byPrompt.get(slot.prompt.id);
    if (!q) {
      const text = slot.text ?? bundle.runs.find((r) => r.promptId === slot.prompt.id)?.promptText ?? "";
      q = { n: byPrompt.size + 1, text, runs: 0, answers: [], state: "next" };
      byPrompt.set(slot.prompt.id, q);
    }
    q.runs += 1;
    const run = bundle.runs.find((r) => r.promptId === slot.prompt.id && r.runNumber === slot.runNumber && r.answer);
    if (run?.answer) q.answers.push({ runNumber: slot.runNumber, preview: previewOf(run.answer) });
    if (i === asking) q.state = "asking";
  });
  const out = [...byPrompt.values()];
  for (const q of out) {
    if (q.state !== "asking") q.state = q.answers.length >= q.runs ? "done" : "next";
  }
  return out;
}
