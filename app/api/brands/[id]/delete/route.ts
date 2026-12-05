import { NextResponse } from "next/server";
import { z } from "zod";
import { viewerFromRequest } from "@/lib/access";
import { guardRoute } from "@/lib/guard";
import { errorKind, log } from "@/lib/log";
import { readStore, storeBackend } from "@/lib/store";

/**
 * "Delete my data": deletes one company and everything in it for good (audits, facts, findings,
 * drafts, brand voice, share links, feedback). Body: { confirm: true }.
 * The company's owner (this browser, or the signed-in owner) only. Saved demo backups and the
 * public sample are public companies: only the admin can delete those.
 * Free allowances already used are kept, so deleting doesn't reset them.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/brands/[id]/delete">) {
  const { id } = await ctx.params;
  const parsed = z.object({ confirm: z.literal(true) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Confirm that you want to delete this data." }, { status: 400 });

  const brand = (await readStore({ brandId: id })).brands.find((b) => b.id === id);
  if (!brand) return NextResponse.json({ error: "We couldn't find that. It may have been deleted." }, { status: 404 });
  if (brand.visibility === "public") {
    const viewer = await viewerFromRequest(request);
    if (!viewer.admin) return NextResponse.json({ error: "Saved demo reports can only be deleted by the site admin." }, { status: 403 });
  } else {
    const guard = await guardRoute(request, { brandId: id }, "write");
    if (!guard.ok) return guard.response;
  }

  try {
    const deleted = await storeBackend().deleteBrand(id);
    log.info({ event: "brand_deleted", route: "brand_delete", kind: brand.visibility === "public" ? "public" : "private" });
    return NextResponse.json({ ok: true, deleted });
  } catch (err) {
    log.error({ event: "brand_delete_failed", route: "brand_delete", kind: errorKind(err) });
    return NextResponse.json({ error: "MarCo couldn't delete this data just now. Please try again." }, { status: 500 });
  }
}
