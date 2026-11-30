import { NextResponse } from "next/server";
import { z } from "zod";
import { userFromRequest } from "@/lib/auth";
import { storeBackend } from "@/lib/store";

/** Turns off a share link. Only the account that made it can. */
export async function POST(request: Request) {
  const user = await userFromRequest(request);
  if (!user) return NextResponse.json({ error: "Sign in to continue.", signIn: true }, { status: 401 });
  const parsed = z.object({ id: z.string().regex(/^[0-9a-f]{64}$/) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That request isn't valid." }, { status: 400 });
  const ok = await storeBackend().revokeShareLink(parsed.data.id, user.id);
  if (!ok) return NextResponse.json({ error: "We couldn't find that link, or it's already off." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
