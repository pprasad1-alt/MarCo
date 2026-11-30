import { NextResponse } from "next/server";
import { viewerFromRequest } from "@/lib/access";
import { uuidFrom } from "@/lib/accounts";
import { prospectEmailDraft } from "@/lib/prospect";
import { buildSnapshotResults } from "@/lib/results";
import { createShareLink, publicResults } from "@/lib/share";
import { getSnapshotBundle } from "@/lib/store";

/** Makes the prospect's private 30-day share link and an editable email draft (admins only). Nothing is sent. */
export async function POST(request: Request, ctx: RouteContext<"/api/admin/prospects/[id]/share">) {
  const { id } = await ctx.params;
  const viewer = await viewerFromRequest(request);
  if (!viewer.admin) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const bundle = await getSnapshotBundle(id);
  if (!bundle?.brand?.prospectAt) return NextResponse.json({ error: "That isn't a prospect report." }, { status: 404 });
  const link = await createShareLink(bundle, bundle.brand.ownerId ?? viewer.actorId ?? uuidFrom("admin"));
  if (!link.ok) return NextResponse.json({ error: link.error }, { status: 400 });
  const shareUrl = new URL(`/s/${link.token}`, request.url).toString();
  // The email quotes only what the share link shows: public-source findings.
  const results = bundle.facts.some((f) => f.confirmed) ? publicResults(bundle) : buildSnapshotResults(bundle);
  const draft = prospectEmailDraft({ brandName: bundle.brand.name, category: bundle.brand.category, results, shareUrl, ranAt: bundle.audit.createdAt });
  return NextResponse.json({ shareUrl, draft, expiresAt: link.link.expiresAt });
}
