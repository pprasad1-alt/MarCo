import { NextResponse } from "next/server";
import { runCoverage } from "@/lib/coverage-run";
import { guardRoute } from "@/lib/guard";

/** Runs (or continues) the website coverage check for an audit. Owner only; cached once finished. */
export async function POST(request: Request, ctx: RouteContext<"/api/audits/[id]/coverage">) {
  const { id } = await ctx.params;
  const guard = await guardRoute(request, { auditId: id }, "write");
  if (!guard.ok) return guard.response;
  const run = await runCoverage(id);
  if (!run.ok) return NextResponse.json({ error: run.error, waitSeconds: run.waitSeconds ?? null }, { status: run.status });
  return NextResponse.json({ done: run.done, batchesDone: run.report.batchesDone, batches: run.report.batches });
}
