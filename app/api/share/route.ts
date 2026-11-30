import { NextResponse } from "next/server";
import { z } from "zod";
import { accountsOn } from "@/lib/accounts";
import { guardRoute } from "@/lib/guard";
import { createShareLink } from "@/lib/share";
import { getSnapshotBundle } from "@/lib/store";
import { track } from "@/lib/events";

/** "Share this snapshot": creates a 30-day link to a public view. Owners only (signed in, or the owner-token browser with accounts off). */
export async function POST(request: Request) {
  const parsed = z.object({ auditId: z.string().min(1).max(100) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That request isn't valid." }, { status: 400 });
  const guard = await guardRoute(request, { auditId: parsed.data.auditId }, "write");
  if (!guard.ok) return guard.response;
  const actorId = guard.viewer.actorId;
  if (!actorId) {
    return accountsOn()
      ? NextResponse.json({ error: "Sign in to share.", signIn: true }, { status: 401 })
      : NextResponse.json({ error: "Only the browser that started this snapshot can share it." }, { status: 403 });
  }
  const bundle = await getSnapshotBundle(parsed.data.auditId);
  if (!bundle) return NextResponse.json({ error: "We couldn't find that snapshot." }, { status: 404 });
  const result = await createShareLink(bundle, actorId);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  await track("share_link_created", { userId: guard.viewer.user?.id, props: { mode: bundle.audit.mode ?? null } });
  const url = new URL(`/s/${result.token}`, request.url).toString();
  return NextResponse.json({ url, expiresAt: result.link.expiresAt }, { status: 201 });
}
