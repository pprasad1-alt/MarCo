import { NextResponse } from "next/server";
import { inheritedMode, startReAudit } from "@/lib/audit";
import { spendFreeAllowance } from "@/lib/allowances";
import { guardRoute } from "@/lib/guard";
import { claimLiveRun } from "@/lib/limits";
import { log } from "@/lib/log";
import { getMode } from "@/lib/mode";
import { isOwner } from "@/lib/owner";
import { track } from "@/lib/events";

/**
 * Starts a re-audit (same 5 questions, 3 fresh runs each). Needs the signed-in owner;
 * live re-audits use the account's free allowance and count against the daily deep audit cap.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/audits/[id]/reaudit">) {
  const { id } = await ctx.params;
  const guard = await guardRoute(request, { auditId: id }, "write");
  if (!guard.ok) return guard.response;

  const mode = await inheritedMode(id, getMode()).catch(() => getMode());
  const live = mode.mode !== "MOCK";
  const allowance = await spendFreeAllowance(guard.viewer, "reaudits", live, guard.brand.id);
  if (!allowance.ok) return NextResponse.json({ error: allowance.message, limitReached: true }, { status: 403 });

  const cap = live && !isOwner(request) && !guard.viewer.admin ? await claimLiveRun("deep", null) : null;
  if (cap && !cap.ok) {
    await allowance.refund();
    log.warn({ event: "cap_reached", route: "reaudit", kind: cap.reason });
    return NextResponse.json({ error: cap.message, capReached: true }, { status: 429 });
  }
  const result = await startReAudit(id);
  if (!result.ok) {
    await Promise.all([cap?.refund(), allowance.refund()]);
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  await track("reaudit_run", { userId: guard.viewer.user?.id, props: { mode: mode.mode } });
  return NextResponse.json({ auditId: result.auditId }, { status: 201 });
}
