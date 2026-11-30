/**
 * The account page's history for one company: audits and re-audits as they ran, and
 * each correction's status changes over time (approved, exported, published).
 */
import type { StoreData } from "@/lib/store";
import { FOCUS_AREA_LABELS } from "@/lib/types";

export type HistoryItem = {
  at: string;
  kind: "snapshot" | "deep" | "re_audit" | "approved" | "exported" | "published";
  label: string;
  href: string;
  detail?: string;
};

const AUDIT_LABEL = { snapshot: "Free snapshot", deep: "Deep audit", re_audit: "Re-audit" } as const;

export function companyHistory(data: StoreData, brandId: string): HistoryItem[] {
  const items: HistoryItem[] = [];
  const audits = data.audits.filter((a) => a.brandId === brandId);
  for (const a of audits) {
    const status = data.progress.find((p) => p.auditId === a.id)?.status;
    items.push({
      at: a.createdAt,
      kind: a.type,
      label: `${AUDIT_LABEL[a.type]}${a.focusArea ? `: ${FOCUS_AREA_LABELS[a.focusArea]}` : ""}`,
      href: a.type === "snapshot" ? `/snapshot/${a.id}/results` : `/audit/${a.id}/report`,
      detail: status === "done" ? "Finished" : status === "failed" ? "Stopped (open to retry)" : "In progress",
    });
  }
  const auditIds = new Set(audits.map((a) => a.id));
  for (const issue of data.issues.filter((i) => auditIds.has(i.auditId))) {
    for (const action of data.actions.filter((a) => a.issueId === issue.id)) {
      const drafts = data.drafts.filter((d) => d.actionId === action.id);
      const first = (pick: (d: (typeof drafts)[number]) => string | null) =>
        drafts.map(pick).filter((x): x is string => Boolean(x)).sort()[0];
      const steps: [HistoryItem["kind"], string | undefined, string][] = [
        ["approved", first((d) => d.approvedAt), "Correction approved"],
        ["exported", first((d) => d.exportedAt), "Correction exported"],
        ["published", first((d) => d.publishedAt), "Correction marked published by you"],
      ];
      for (const [kind, at, label] of steps) {
        if (at) items.push({ at, kind, label, href: `/action/${action.id}`, detail: issue.observedIssue });
      }
    }
  }
  return items.sort((x, y) => y.at.localeCompare(x.at));
}
