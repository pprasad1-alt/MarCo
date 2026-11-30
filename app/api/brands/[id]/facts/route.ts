import { NextResponse } from "next/server";
import { applyFactReview, FactReview } from "@/lib/facts";
import { reopenDraftsForChangedFacts } from "@/lib/actions";
import { reclassifySnapshots } from "@/lib/audit";
import { guardRoute } from "@/lib/guard";
import { updateStore } from "@/lib/store";
import { track } from "@/lib/events";

/** Saves the customer's fact review: confirm, edit or reject each fact. */
export async function POST(request: Request, ctx: RouteContext<"/api/brands/[id]/facts">) {
  const { id } = await ctx.params;
  const guard = await guardRoute(request, { brandId: id }, "write");
  if (!guard.ok) return guard.response;
  const parsed = FactReview.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Something in the form isn't right." }, { status: 400 });
  }
  const result = await updateStore({ brandId: id }, (data) => {
    const brand = data.brands.find((b) => b.id === id);
    if (!brand) return { ok: false as const, error: "We couldn't find that company.", status: 404 };
    const at = new Date().toISOString();
    const brandFacts = data.facts.filter((f) => f.brandId === id);
    const applied = applyFactReview(brandFacts, parsed.data, at);
    if (!applied.ok) return { ...applied, status: 400 };
    // Facts whose meaning changed: edited wording, or confirmed/rejected status flipped.
    const changed = new Set(
      applied.facts
        .filter((f) => {
          const old = brandFacts.find((o) => o.id === f.id);
          return old && (old.value !== f.value || old.confirmed !== f.confirmed || Boolean(old.rejected) !== Boolean(f.rejected));
        })
        .map((f) => f.id),
    );
    data.facts = data.facts.filter((f) => f.brandId !== id).concat(applied.facts);
    brand.factsReviewedAt = at;
    if (parsed.data.profile) {
      brand.name = parsed.data.profile.name;
      brand.category = parsed.data.profile.category;
      brand.competitors = parsed.data.profile.competitors;
      if (parsed.data.profile.buyer !== undefined) brand.buyer = parsed.data.profile.buyer || undefined;
      if (parsed.data.profile.useCases !== undefined) brand.useCases = parsed.data.profile.useCases;
    }
    const reopened = reopenDraftsForChangedFacts(data, id, changed);
    // Snapshot findings are re-labelled against the facts as they are now.
    reclassifySnapshots(data, id);
    return { ok: true as const, reopened: reopened.length, mode: data.audits.find((a) => a.brandId === id && a.type === "snapshot")?.mode ?? null };
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  await track("facts_confirmed", { userId: guard.viewer.user?.id, props: { mode: result.mode } });
  return NextResponse.json({ ok: true, reopenedDrafts: result.reopened });
}
