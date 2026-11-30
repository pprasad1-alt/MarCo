/**
 * Free-account allowances: 1 deep audit, 1 corrective draft and 1 re-audit per account.
 * Counted atomically in the database. Mock runs (sample data) never count, and admins
 * (MARCO_ADMIN_EMAILS) are not limited.
 */
import type { Viewer } from "@/lib/access";
import { storeBackend } from "@/lib/store";
import type { AccountUsage, Allowance } from "@/lib/types";

export const FREE_LIMITS: AccountUsage = { deepAudits: 1, drafts: 1, reaudits: 1 };

const LIMIT_MESSAGES: Record<Allowance, string> = {
  deepAudits: "Free accounts include 1 deep audit, and you've used yours. Paid plans with more audits are coming soon.",
  drafts: "Free accounts include 1 corrective draft, and you've used yours on another correction. Paid plans with more drafts are coming soon.",
  reaudits: "Free accounts include 1 re-audit, and you've used yours. Paid plans with regular re-audits are coming soon.",
};

export type AllowanceResult = { ok: true; refund: () => Promise<void> } | { ok: false; message: string };

export async function spendFreeAllowance(viewer: Viewer, kind: Allowance, live: boolean): Promise<AllowanceResult> {
  const noop = { ok: true as const, refund: async () => undefined };
  if (!live || viewer.admin) return noop;
  if (!viewer.user) return { ok: false, message: "Sign in to continue." };
  const userId = viewer.user.id;
  const used = await storeBackend().useAllowance(userId, kind, FREE_LIMITS[kind]);
  if (!used) return { ok: false, message: LIMIT_MESSAGES[kind] };
  return { ok: true, refund: () => storeBackend().refundAllowance(userId, kind) };
}

/** What's left, for the account page. */
export async function remainingAllowances(userId: string): Promise<{ kind: Allowance; used: number; limit: number }[]> {
  const usage = await storeBackend().getUsage(userId);
  return (Object.keys(FREE_LIMITS) as Allowance[]).map((kind) => ({ kind, used: usage[kind], limit: FREE_LIMITS[kind] }));
}
