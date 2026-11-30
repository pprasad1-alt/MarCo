/**
 * "Is this finding right? Yes / No". Feedback is saved with the finding's label,
 * the model, the question (and its version) and the analysis prompt version, so
 * disagreements can be traced to their cause. "No" on a deep-audit issue also sets
 * the issue aside (what "This isn't right" used to do); "Yes" brings it back.
 */
import { z } from "zod";
import { setIssueDismissed } from "@/lib/actions";
import { findingKindForClaim, findingKindForGap } from "@/lib/findings";
import { ANALYSIS_PROMPT_VERSION } from "@/lib/live";
import { readStore, storeBackend } from "@/lib/store";
import { FeedbackReason, type FindingFeedback } from "@/lib/types";

export const FeedbackInput = z.object({
  auditId: z.string().min(1).max(100),
  findingId: z.string().min(1).max(200),
  verdict: z.enum(["yes", "no"]),
  reason: FeedbackReason.nullable().optional(),
  note: z.string().trim().max(500).optional(),
});
export type FeedbackInput = z.infer<typeof FeedbackInput>;

export const REASON_LABELS: Record<FeedbackReason, string> = {
  wrong_fact: "The fact is wrong",
  wrong_label: "Wrong label",
  not_relevant: "Not relevant",
  other: "Other",
};

export async function recordFeedback(input: FeedbackInput, ownerId: string): Promise<{ ok: true; feedback: FindingFeedback } | { ok: false; error: string; status: number }> {
  const data = await readStore({ auditId: input.auditId });
  const audit = data.audits.find((a) => a.id === input.auditId);
  if (!audit) return { ok: false, error: "We couldn't find that audit.", status: 404 };
  const runs = data.auditRuns.filter((r) => r.auditId === audit.id);
  const runIds = new Set(runs.map((r) => r.id));

  const claim = data.claims.find((c) => c.id === input.findingId && runIds.has(c.auditRunId));
  const gap = data.gaps.find((g) => g.id === input.findingId && runIds.has(g.auditRunId));
  const issue = data.issues.find((i) => i.id === input.findingId && i.auditId === audit.id);
  if (!claim && !gap && !issue) return { ok: false, error: "We couldn't find that finding.", status: 404 };

  const runId =
    claim?.auditRunId ??
    gap?.auditRunId ??
    data.claims.find((c) => issue!.claimIds.includes(c.id))?.auditRunId ??
    data.gaps.find((g) => issue!.gapIds.includes(g.id))?.auditRunId;
  const run = runs.find((r) => r.id === runId);
  const label = claim ? findingKindForClaim(claim.label) : gap ? findingKindForGap(gap.type) : issue!.kind;
  const potential = claim ? claim.potential : gap ? gap.potential : false;

  const feedback: FindingFeedback = {
    id: `${ownerId.slice(0, 8)}-${input.findingId}`,
    ownerId,
    brandId: audit.brandId,
    auditId: audit.id,
    findingId: input.findingId,
    findingType: issue && !claim && !gap ? "issue" : "finding",
    label,
    potential,
    verdict: input.verdict,
    reason: input.verdict === "no" ? (input.reason ?? null) : null,
    note: input.verdict === "no" && input.note ? input.note : null,
    modelId: run?.modelId ?? null,
    promptId: run?.promptId ?? null,
    promptVersion: run?.promptVersion ?? null,
    analysisPromptVersion: run ? (run.mode === "MOCK" ? "mock" : ANALYSIS_PROMPT_VERSION) : null,
    createdAt: new Date().toISOString(),
  };
  await storeBackend().saveFeedback(feedback);

  if (feedback.findingType === "issue") {
    const reasonText = feedback.reason ? `${REASON_LABELS[feedback.reason]}${feedback.note ? `: ${feedback.note}` : ""}` : feedback.note ?? undefined;
    await setIssueDismissed(input.findingId, input.verdict === "no", reasonText);
  }
  return { ok: true, feedback };
}

/** Feedback already given on an audit, by finding id (for showing the current answer). */
export async function feedbackByFinding(auditId: string, ownerId: string | null | undefined): Promise<Record<string, Pick<FindingFeedback, "verdict" | "reason">>> {
  if (!ownerId) return {};
  const list = await storeBackend().listFeedback(auditId, ownerId).catch(() => []);
  return Object.fromEntries(list.map((f) => [f.findingId, { verdict: f.verdict, reason: f.reason }]));
}
