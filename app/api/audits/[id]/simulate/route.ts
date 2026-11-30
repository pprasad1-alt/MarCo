import { NextResponse } from "next/server";
import { switchToSimulation } from "@/lib/audit";
import { guardAuditStep } from "@/lib/guard";

/** The customer chose "Run as simulation instead" (only offered after grounding was unavailable). */
export async function POST(request: Request, ctx: RouteContext<"/api/audits/[id]/simulate">) {
  const { id } = await ctx.params;
  const guard = await guardAuditStep(request, id);
  if (!guard.ok) return guard.response;
  const result = await switchToSimulation(id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}
