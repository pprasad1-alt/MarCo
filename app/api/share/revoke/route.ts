import { NextResponse } from "next/server";
import { z } from "zod";
import { viewerFromRequest } from "@/lib/access";
import { storeBackend } from "@/lib/store";

/** Turns off a share link. Only the account (or, with accounts off, the browser) that made it can. */
export async function POST(request: Request) {
  const { actorId } = await viewerFromRequest(request);
  if (!actorId) return NextResponse.json({ error: "Only the browser or account that made this link can turn it off." }, { status: 403 });
  const parsed = z.object({ id: z.string().regex(/^[0-9a-f]{64}$/) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That request isn't valid." }, { status: 400 });
  const ok = await storeBackend().revokeShareLink(parsed.data.id, actorId);
  if (!ok) return NextResponse.json({ error: "We couldn't find that link, or it's already off." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
