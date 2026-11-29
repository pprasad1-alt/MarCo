import { NextResponse } from "next/server";
import { inheritedMode, startReAudit } from "@/lib/audit";
import { claimLiveRun } from "@/lib/limits";
import { log } from "@/lib/log";
import { getMode } from "@/lib/mode";
import { isOwner } from "@/lib/owner";

/** Starts a re-audit (same 5 questions, 3 fresh runs each). Counts against the daily deep audit cap. */
export async function POST(request: Request, ctx: RouteContext<"/api/audits/[id]/reaudit">) {
  const { id } = await ctx.params;
  const mode = await inheritedMode(id, getMode()).catch(() => getMode());
  const cap = mode.mode !== "MOCK" && !isOwner(request) ? await claimLiveRun("deep", null) : null;
  if (cap && !cap.ok) {
    log.warn({ event: "cap_reached", route: "reaudit", kind: cap.reason });
    return NextResponse.json({ error: cap.message, capReached: true }, { status: 429 });
  }
  const result = await startReAudit(id);
  if (!result.ok) {
    await cap?.refund();
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json({ auditId: result.auditId }, { status: 201 });
}
