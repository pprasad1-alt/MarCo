import { NextResponse } from "next/server";
import { z } from "zod";
import { createCoverageAction } from "@/lib/coverage-actions";
import { guardRoute } from "@/lib/guard";

const Body = z.object({ promptId: z.string().min(1).max(200) });

/** Makes an action card from one website coverage result (or returns the one already made). Owner only. */
export async function POST(request: Request, ctx: RouteContext<"/api/audits/[id]/coverage/action">) {
  const { id } = await ctx.params;
  const guard = await guardRoute(request, { auditId: id }, "write");
  if (!guard.ok) return guard.response;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That request isn't valid." }, { status: 400 });
  const made = await createCoverageAction(id, parsed.data.promptId);
  if (!made.ok) return NextResponse.json({ error: made.error }, { status: made.status });
  return NextResponse.json({ actionId: made.actionId, outcome: made.outcome }, { status: 201 });
}
