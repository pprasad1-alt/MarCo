/**
 * Free-account allowances: 1 deep audit, 1 corrective draft and 1 re-audit per account.
 * With accounts off (MARCO_ACCOUNTS=off) they count per company per owner token instead.
 * Counted atomically in the database. Mock runs (sample data) never count, and admins
 * (MARCO_ADMIN_EMAILS, or an unlocked admin browser with accounts off) are not limited.
 */
import type { Viewer } from "@/lib/access";
import { accountsOn, browserAllowanceId } from "@/lib/accounts";
import { storeBackend } from "@/lib/store";
import type { AccountUsage, Allowance } from "@/lib/types";

export const FREE_LIMITS: AccountUsage = { deepAudits: 1, drafts: 1, reaudits: 1 };

const LIMIT_MESSAGES: Record<Allowance, string> = {
  deepAudits: "Free accounts include 1 deep audit, and you've used yours. Paid plans with more audits are coming soon.",
  drafts: "Free accounts include 1 corrective draft, and you've used yours on another correction. Paid plans with more drafts are coming soon.",
  reaudits: "Free accounts include 1 re-audit, and you've used yours. Paid plans with regular re-audits are coming soon.",
};

export type AllowanceResult = { ok: true; refund: () => Promise<void> } | { ok: false; message: string };

const BROWSER_LIMIT_MESSAGES: Record<Allowance, string> = {
  deepAudits: "The free version includes 1 deep audit per company, and this company has used it. Paid plans with more audits are coming soon.",
  drafts: "The free version includes 1 corrective draft per company, and this company has used it on another correction. Paid plans with more drafts are coming soon.",
  reaudits: "The free version includes 1 re-audit per company, and this company has used it. Paid plans with regular re-audits are coming soon.",
};

/** `brandId` is the company being worked on (used when accounts are off). */
export async function spendFreeAllowance(viewer: Viewer, kind: Allowance, live: boolean, brandId?: string): Promise<AllowanceResult> {
  const noop = { ok: true as const, refund: async () => undefined };
  if (!live || viewer.admin) return noop;
  let userId: string;
  if (!accountsOn()) {
    if (!viewer.tokenHash || !brandId) return { ok: false, message: "Only the browser that started this snapshot can continue it." };
    userId = browserAllowanceId(viewer.tokenHash, brandId);
  } else {
    if (!viewer.user) return { ok: false, message: "Sign in to continue." };
    userId = viewer.user.id;
  }
  const used = await storeBackend().useAllowance(userId, kind, FREE_LIMITS[kind]);
  if (!used) return { ok: false, message: (accountsOn() ? LIMIT_MESSAGES : BROWSER_LIMIT_MESSAGES)[kind] };
  return { ok: true, refund: () => storeBackend().refundAllowance(userId, kind) };
}

/** What's left, for the account page. */
export async function remainingAllowances(userId: string): Promise<{ kind: Allowance; used: number; limit: number }[]> {
  const usage = await storeBackend().getUsage(userId);
  return (Object.keys(FREE_LIMITS) as Allowance[]).map((kind) => ({ kind, used: usage[kind], limit: FREE_LIMITS[kind] }));
}
