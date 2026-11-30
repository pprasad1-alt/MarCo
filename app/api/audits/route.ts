import { NextResponse } from "next/server";
import { z } from "zod";
import { inheritedMode, startDeepAudit } from "@/lib/audit";
import { spendFreeAllowance } from "@/lib/allowances";
import { guardRoute } from "@/lib/guard";
import { claimLiveRun } from "@/lib/limits";
import { log } from "@/lib/log";
import { getMode } from "@/lib/mode";
import { isOwner } from "@/lib/owner";
import { FocusArea } from "@/lib/types";
import { track } from "@/lib/events";

const Body = z.object({
  snapshotId: z.string().min(1),
  focusArea: FocusArea,
  /** The customer's wording for each planned question (same order). Checked on the server. */
  questions: z.array(z.object({ promptId: z.string().min(1), text: z.string().max(400) })).max(10).optional(),
});

/**
 * Starts a deep audit of one focus area. Needs the signed-in owner. Live deep audits
 * use the account's free allowance and count against the daily cap.
 */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a focus area." }, { status: 400 });
  const guard = await guardRoute(request, { auditId: parsed.data.snapshotId }, "write");
  if (!guard.ok) return guard.response;

  const mode = await inheritedMode(parsed.data.snapshotId, getMode()).catch(() => getMode());
  const live = mode.mode !== "MOCK";
  const allowance = await spendFreeAllowance(guard.viewer, "deepAudits", live, guard.brand.id);
  if (!allowance.ok) return NextResponse.json({ error: allowance.message, limitReached: true }, { status: 403 });

  const cap = live && !isOwner(request) && !guard.viewer.admin ? await claimLiveRun("deep", null) : null;
  if (cap && !cap.ok) {
    await allowance.refund();
    log.warn({ event: "cap_reached", route: "deep_audit", kind: cap.reason });
    return NextResponse.json({ error: cap.message, capReached: true }, { status: 429 });
  }
  const result = await startDeepAudit(parsed.data.snapshotId, parsed.data.focusArea, undefined, parsed.data.questions);
  if (!result.ok) {
    await Promise.all([cap?.refund(), allowance.refund()]);
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  await track("deep_audit_started", { userId: guard.viewer.user?.id, props: { mode: mode.mode, focusArea: parsed.data.focusArea } });
  return NextResponse.json({ auditId: result.auditId }, { status: 201 });
}
