import { NextResponse } from "next/server";

import { advanceSnapshot, SnapshotNotFoundError } from "@/lib/audit";
import { guardAuditStep } from "@/lib/guard";
import { liveQuestions } from "@/lib/live-progress";
import { getSnapshotBundle } from "@/lib/store";
import { errorKind, log } from "@/lib/log";

// Live steps call Gemini and Tavily; allow up to a minute (Vercel limit).
export const maxDuration = 60;

/** Runs the next step of any audit (one answer at a time) and returns progress. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const guard = await guardAuditStep(request, id);
    if (!guard.ok) return guard.response;
    const status = await advanceSnapshot(id);
    const bundle = await getSnapshotBundle(id).catch(() => null);
    return NextResponse.json({ ...status, live: bundle ? liveQuestions(bundle) : [] });
  } catch (err) {
    if (err instanceof SnapshotNotFoundError) {
      return NextResponse.json({ error: "We couldn't find that audit. Please start a new one." }, { status: 404 });
    }
    log.error({ event: "step_request_failed", route: "step", auditId: id, kind: errorKind(err), message: (err as Error).message });
    return NextResponse.json({ error: "Something went wrong on our side. Please try again." }, { status: 500 });
  }
}
