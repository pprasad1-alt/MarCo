/**
 * Turns a website coverage result into an action card (issue + action + first draft), on request.
 * The plan (outcome, destination, draft facts) comes from lib/coverage.ts planCoverageAction and
 * follows the existing trust rules; the draft starts from the fixed template and is claim-checked
 * like every other draft (Gemini may rewrite it from the same facts when it is first opened).
 */
import { coverageDraftText, planCoverageAction } from "@/lib/coverage";
import { checkDraftClaims } from "@/lib/drafts";
import { updateStore } from "@/lib/store";

export type MadeAction = { ok: true; actionId: string; outcome: "correction" | "no_correction" | "investigate" } | { ok: false; status: number; error: string };

export async function createCoverageAction(auditId: string, promptId: string): Promise<MadeAction> {
  return updateStore({ auditId }, (data): MadeAction => {
    const audit = data.audits.find((a) => a.id === auditId);
    const brand = audit && data.brands.find((b) => b.id === audit.brandId);
    const result = audit?.coverage?.results.find((r) => r.promptId === promptId);
    const question = audit?.questions?.find((q) => q.promptId === promptId);
    if (!audit || !brand || !result || !question) return { ok: false, status: 404, error: "We couldn't find that coverage result." };
    if (result.actionId) {
      const existing = data.actions.find((a) => a.id === result.actionId);
      if (existing) return { ok: true, actionId: existing.id, outcome: existing.outcome };
    }
    const facts = data.facts.filter((f) => f.brandId === brand.id);
    const plan = planCoverageAction(result, question, facts, brand.name);
    const n = data.issues.filter((i) => i.auditId === auditId && i.source === "website_coverage").length + 1;
    const issueId = `${auditId}-wc${n}`;
    const actionId = `${issueId}-a`;
    data.issues.push({
      id: issueId,
      auditId,
      kind: "coverage_gap",
      observedIssue: plan.observedIssue,
      claimIds: [],
      gapIds: [],
      evidenceExcerpt: plan.evidence,
      relevance: plan.relevance,
      impact: plan.impact,
      evidenceStrength: plan.evidenceStrength,
      rejectedByUser: false,
      source: "website_coverage",
      coverageStatus: result.status,
    });
    data.actions.push({
      id: actionId,
      issueId,
      contentCheckResult: plan.contentCheckResult,
      contentCheckNote: plan.contentCheckNote,
      destination: plan.destination,
      outcome: plan.outcome,
      recommendedAction: plan.recommendedAction,
      reason: plan.reason,
      status: "Draft",
      ...(plan.draftDestination ? { draftDestination: plan.draftDestination } : {}),
    });
    if (plan.outcome === "correction") {
      const text = coverageDraftText(brand.name, plan.draftFacts);
      data.drafts.push({
        id: `${actionId}-d1`,
        actionId,
        revisionNumber: 1,
        text,
        claimChecks: checkDraftClaims(text, facts),
        approvedAt: null,
        exportedAt: null,
        publishedAt: null,
      });
    }
    result.actionId = actionId;
    return { ok: true, actionId, outcome: plan.outcome };
  });
}
