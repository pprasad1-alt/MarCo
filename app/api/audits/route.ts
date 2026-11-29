import { NextResponse } from "next/server";
import { z } from "zod";
import { inheritedMode, startDeepAudit } from "@/lib/audit";
import { claimLiveRun } from "@/lib/limits";
import { log } from "@/lib/log";
import { getMode } from "@/lib/mode";
import { isOwner } from "@/lib/owner";
import { FocusArea } from "@/lib/types";

const Body = z.object({
  snapshotId: z.string().min(1),
  focusArea: FocusArea,
  /** The customer's wording for each planned question (same order). Checked on the server. */
  questions: z.array(z.object({ promptId: z.string().min(1), text: z.string().max(400) })).max(10).optional(),
});

/** Starts a deep audit of one focus area. Live deep audits count against the daily cap. */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a focus area." }, { status: 400 });
  const mode = await inheritedMode(parsed.data.snapshotId, getMode()).catch(() => getMode());
  const cap = mode.mode !== "MOCK" && !isOwner(request) ? await claimLiveRun("deep", null) : null;
  if (cap && !cap.ok) {
    log.warn({ event: "cap_reached", route: "deep_audit", kind: cap.reason });
    return NextResponse.json({ error: cap.message, capReached: true }, { status: 429 });
  }
  const result = await startDeepAudit(parsed.data.snapshotId, parsed.data.focusArea, undefined, parsed.data.questions);
  if (!result.ok) {
    await cap?.refund();
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json({ auditId: result.auditId }, { status: 201 });
}
