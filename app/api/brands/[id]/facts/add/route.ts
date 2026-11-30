import { NextResponse } from "next/server";
import { founderFact, NewFact } from "@/lib/founder-facts";
import { guardRoute } from "@/lib/guard";
import { updateStore } from "@/lib/store";

/** "Add a missing fact" on Confirm facts. Signed-in owners only. */
export async function POST(request: Request, ctx: RouteContext<"/api/brands/[id]/facts/add">) {
  const { id } = await ctx.params;
  const guard = await guardRoute(request, { brandId: id }, "write");
  if (!guard.ok) return guard.response;
  const parsed = NewFact.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the fact and try again." }, { status: 400 });
  const result = await updateStore({ brandId: id }, (data) => {
    const made = founderFact(id, data.facts.filter((f) => f.brandId === id), parsed.data, new Date().toISOString());
    if (made.ok) data.facts.push(made.fact);
    return made;
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ fact: result.fact }, { status: 201 });
}
