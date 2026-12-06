/**
 * Corrective action lifecycle: Draft -> In review -> Approved -> Exported -> Published.
 *
 *  - Saving an edit creates a new draft revision and clears any approval.
 *  - Approval is blocked unless every sentence links to a confirmed fact or source
 *    (re-checked here on the server; the editor's check is only a preview).
 *  - Export never publishes anything. MarCo has no publishing, ever.
 *  - "Published" is set only when the customer says they published it themselves.
 */
import { z } from "zod";
import { checkDraftClaims, factSentence, type ClaimLink } from "@/lib/drafts";
import { DRAFT_FORMATS, formatDraftText } from "@/lib/draft-formats";
import { draftVoice } from "@/lib/brand-voice";
import { writeDraft, type WrittenDraft } from "@/lib/draft-writer";
import type { ModeInfo } from "@/lib/mode";
import { readStore } from "@/lib/store";
import { updateStore, type StoreData } from "@/lib/store";
import { canApproveDraft, type Action, type Draft } from "@/lib/types";

export const ActionOp = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("save"),
    text: z.string().trim().min(1, "The draft can't be empty.").max(5000, "Keep the draft under 5,000 characters."),
    links: z
      .array(
        z.object({
          claimText: z.string().max(2000),
          factId: z.string().nullable().optional(),
          sourceUrl: z.string().max(2048).nullable().optional(),
          /** "I confirm this myself (no public source)" for a fact the founder added. */
          confirmedByYou: z.boolean().optional(),
        }),
      )
      .max(200)
      .default([]),
  }),
  z.object({ op: z.literal("format"), format: z.enum(DRAFT_FORMATS) }),
  z.object({ op: z.literal("approve") }),
  z.object({ op: z.literal("export") }),
  z.object({ op: z.literal("publish") }),
]);
export type ActionOp = z.infer<typeof ActionOp>;

export type ActionResult = { ok: true; action: Action; draft: Draft } | { ok: false; error: string; status?: number };

function now() {
  return new Date().toISOString();
}

function context(data: StoreData, actionId: string) {
  const action = data.actions.find((a) => a.id === actionId);
  const issue = action && data.issues.find((i) => i.id === action.issueId);
  const audit = issue && data.audits.find((a) => a.id === issue.auditId);
  const facts = audit ? data.facts.filter((f) => f.brandId === audit.brandId) : [];
  const drafts = data.drafts.filter((d) => d.actionId === actionId).sort((a, b) => a.revisionNumber - b.revisionNumber);
  return { action, issue, audit, facts, drafts, latest: drafts.at(-1) };
}

/** The buyer question behind an action (the run's question, or the website coverage question). */
function questionFor(data: StoreData, actionId: string): string | undefined {
  const action = data.actions.find((a) => a.id === actionId);
  const issue = action && data.issues.find((i) => i.id === action.issueId);
  if (!issue) return undefined;
  const audit = data.audits.find((a) => a.id === issue.auditId);
  const runId = data.gaps.find((g) => issue.gapIds.includes(g.id))?.auditRunId ?? data.claims.find((c) => issue.claimIds.includes(c.id))?.auditRunId;
  return data.auditRuns.find((r) => r.id === runId)?.promptText ?? audit?.coverage?.results.find((r) => r.actionId === actionId)?.question;
}

/** Links already on a draft (manual or automatic), reused when re-checking. */
function linksFrom(draft: Draft): ClaimLink[] {
  return draft.claimChecks
    .filter((c) => c.factId || c.sourceUrl)
    .map((c) => ({ claimText: c.claimText, factId: c.factId, sourceUrl: c.sourceUrl, ...(c.confirmedByYou ? { confirmedByYou: true } : {}) }));
}

export function applyActionOp(actionId: string, input: ActionOp): Promise<ActionResult> {
  return updateStore({ actionId }, (data): ActionResult => {
    const { action, issue, audit, facts, drafts, latest } = context(data, actionId);
    if (!action) return { ok: false, error: "We couldn't find that action.", status: 404 };
    if (action.outcome !== "correction" || !latest) {
      return { ok: false, error: "This action doesn't have a draft. Its outcome is investigation, not new content.", status: 400 };
    }

    switch (input.op) {
      case "save": {
        if (input.text === latest.text && JSON.stringify(input.links) === JSON.stringify(linksFrom(latest))) {
          return { ok: true, action, draft: latest };
        }
        const draft: Draft = {
          id: `${action.id}-d${latest.revisionNumber + 1}`,
          actionId: action.id,
          revisionNumber: latest.revisionNumber + 1,
          text: input.text,
          claimChecks: checkDraftClaims(input.text, facts, input.links, latest.format),
          approvedAt: null,
          exportedAt: null,
          publishedAt: null,
          ...(latest.format ? { format: latest.format } : {}),
        };
        data.drafts.push(draft);
        action.status = "In review";
        return { ok: true, action, draft };
      }
      case "format": {
        // A new revision in another format, from the same confirmed facts (fixed template, claim-checked).
        if (action.status === "Published") return { ok: false, error: "This correction is already published.", status: 400 };
        const current = latest.format ?? "page_section";
        if (input.format === current) return { ok: true, action, draft: latest };
        const confirmed = facts.filter((f) => f.confirmed && !f.rejected);
        const linked = (d: Draft | undefined) => new Set((d?.claimChecks ?? []).map((c) => c.factId).filter(Boolean));
        let ids = linked(latest);
        if (![...ids].some((id) => confirmed.some((f) => f.id === id))) ids = linked(drafts[0]);
        const draftFacts = confirmed.filter((f) => ids.has(f.id));
        if (draftFacts.length === 0) {
          return { ok: false, error: "This draft isn't linked to any confirmed fact yet, so MarCo can't write it in another format.", status: 400 };
        }
        const brand = audit && data.brands.find((b) => b.id === audit.brandId);
        const brandName = brand?.name ?? "We";
        const wrongText = (issue?.kind === "inaccurate" || issue?.kind === "partly_accurate") ? issue.evidenceExcerpt : null;
        const text =
          input.format === "page_section"
            ? draftFacts.map((f) => factSentence(brandName, f)).join(" ")
            : formatDraftText(input.format, { brandName, facts: draftFacts, question: questionFor(data, actionId), wrongText });
        const draft: Draft = {
          id: `${action.id}-d${latest.revisionNumber + 1}`,
          actionId: action.id,
          revisionNumber: latest.revisionNumber + 1,
          text,
          claimChecks: checkDraftClaims(text, facts, [], input.format),
          approvedAt: null,
          exportedAt: null,
          publishedAt: null,
          writtenBy: "template",
          format: input.format,
        };
        data.drafts.push(draft);
        action.status = "In review";
        return { ok: true, action, draft };
      }
      case "approve": {
        // Re-check against the facts as they are now, not as the browser saw them.
        const checks = checkDraftClaims(latest.text, facts, linksFrom(latest), latest.format);
        latest.claimChecks = checks;
        if (!canApproveDraft({ claimChecks: checks })) {
          const n = checks.filter((c) => !c.supported).length;
          return {
            ok: false,
            error: `${n} ${n === 1 ? "sentence isn't" : "sentences aren't"} linked to a confirmed fact or source yet. Link or remove ${n === 1 ? "it" : "them"} before approving.`,
            status: 400,
          };
        }
        latest.approvedAt = latest.approvedAt ?? now();
        if (action.status !== "Exported" && action.status !== "Published") action.status = "Approved";
        return { ok: true, action, draft: latest };
      }
      case "export": {
        if (!latest.approvedAt) return { ok: false, error: "Approve the draft before exporting it.", status: 400 };
        latest.exportedAt = latest.exportedAt ?? now();
        if (action.status !== "Published") action.status = "Exported";
        return { ok: true, action, draft: latest };
      }
      case "publish": {
        if (!latest.exportedAt) return { ok: false, error: "Export the draft and publish it on your site first.", status: 400 };
        latest.publishedAt = latest.publishedAt ?? now();
        action.status = "Published";
        return { ok: true, action, draft: latest };
      }
    }
  });
}

/** The customer says an issue isn't a real problem (or undoes that). */
export function setIssueDismissed(issueId: string, dismissed: boolean, reason?: string): Promise<boolean> {
  return updateStore({ issueId }, (data) => {
    const issue = data.issues.find((i) => i.id === issueId);
    if (!issue) return false;
    issue.rejectedByUser = dismissed;
    if (dismissed && reason) issue.rejectionReason = reason.slice(0, 500);
    else delete issue.rejectionReason;
    return true;
  });
}

/**
 * A confirmed fact changed (edited, rejected or unconfirmed) after drafts were written.
 * Every draft that relies on one of those facts gets a new revision, re-checked
 * against the current facts, and goes back to "In review" (approval cleared).
 * Published drafts are left alone: only the customer changes that status.
 * Returns the ids of the actions sent back to review.
 */
export function reopenDraftsForChangedFacts(data: StoreData, brandId: string, changedFactIds: Set<string>): string[] {
  if (changedFactIds.size === 0) return [];
  const facts = data.facts.filter((f) => f.brandId === brandId);
  const auditIds = new Set(data.audits.filter((a) => a.brandId === brandId).map((a) => a.id));
  const reopened: string[] = [];
  for (const action of data.actions) {
    if (action.outcome !== "correction" || action.status === "Published") continue;
    const issue = data.issues.find((i) => i.id === action.issueId);
    if (!issue || !auditIds.has(issue.auditId)) continue;
    const drafts = data.drafts.filter((d) => d.actionId === action.id).sort((a, b) => a.revisionNumber - b.revisionNumber);
    const latest = drafts.at(-1);
    if (!latest || !latest.claimChecks.some((c) => c.factId && changedFactIds.has(c.factId))) continue;
    const links = linksFrom(latest).filter((l) => !(l.factId && changedFactIds.has(l.factId)));
    data.drafts.push({
      id: `${action.id}-d${latest.revisionNumber + 1}`,
      actionId: action.id,
      revisionNumber: latest.revisionNumber + 1,
      text: latest.text,
      claimChecks: checkDraftClaims(latest.text, facts, links, latest.format),
      approvedAt: null,
      exportedAt: null,
      publishedAt: null,
      ...(latest.format ? { format: latest.format } : {}),
    });
    action.status = "In review";
    reopened.push(action.id);
  }
  return reopened;
}


/** The page title words for a draft's destination: "your pricing page", "a 'Kira for plant managers' page". */
export function draftDestinationLabel(destination: string): string {
  const d = destination.charAt(0).toLowerCase() + destination.slice(1);
  return /^(a|an|the|your)\s/.test(d) ? d : `your ${d}`;
}

/**
 * The first time a correction draft is opened, write it as natural copy (Gemini, from ONLY the
 * facts the template used), or keep the fixed template in mock mode or when the AI call fails
 * twice. Only touches an untouched revision 1, so the customer's edits are never overwritten.
 */
export async function writeFirstDraft(actionId: string, mode: Pick<ModeInfo, "mode">, write: typeof writeDraft = writeDraft): Promise<void> {
  const data = await readStore({ actionId });
  const action = data.actions.find((a) => a.id === actionId);
  const latest = data.drafts.filter((d) => d.actionId === actionId).sort((a, b) => a.revisionNumber - b.revisionNumber).at(-1);
  const issue = action && data.issues.find((i) => i.id === action.issueId);
  const audit = issue && data.audits.find((a) => a.id === issue.auditId);
  const brand = audit && data.brands.find((b) => b.id === audit.brandId);
  if (!action || !latest || !issue || !brand || action.outcome !== "correction") return;
  if (latest.revisionNumber !== 1 || latest.writtenBy || action.status !== "Draft") return;
  const facts = data.facts.filter((f) => f.brandId === brand.id);
  const ids = new Set(latest.claimChecks.map((c) => c.factId).filter(Boolean));
  const draftFacts = facts.filter((f) => ids.has(f.id) && f.confirmed && !f.rejected);
  const question = questionFor(data, actionId);
  const written: WrittenDraft =
    mode.mode === "MOCK" || draftFacts.length === 0
      ? { text: latest.text, links: [], writtenBy: "template" }
      : await write({ brand, facts: draftFacts, destination: action.draftDestination ?? action.destination, question, voice: draftVoice(brand) });
  await updateStore({ actionId }, (d) => {
    const draft = d.drafts.find((x) => x.id === latest.id);
    const a = d.actions.find((x) => x.id === actionId);
    if (!draft || !a || draft.writtenBy || draft.revisionNumber !== 1 || a.status !== "Draft") return;
    const all = d.facts.filter((f) => f.brandId === brand.id);
    draft.text = written.text;
    draft.claimChecks = checkDraftClaims(written.text, all, written.links);
    draft.writtenBy = written.writtenBy;
    if (written.brandVoiced) draft.brandVoiced = true;
  });
}
