import { NextResponse } from "next/server";
import { z } from "zod";
import { log } from "@/lib/log";
import { checkOwnerPhrase, OWNER_COOKIE, ownerPassConfigured, ownerToken } from "@/lib/owner";

const Body = z.object({ phrase: z.string().max(500).optional(), remove: z.boolean().optional() });

/** Gives this browser the owner pass (exempt from MarCo's spending caps), or removes it. */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter the owner phrase." }, { status: 400 });
  if (parsed.data.remove) {
    const res = NextResponse.json({ ok: true });
    res.cookies.delete(OWNER_COOKIE);
    return res;
  }
  if (!ownerPassConfigured()) {
    return NextResponse.json({ error: "The owner pass isn't set up: add MARCO_OWNER_KEY (12+ characters) in Vercel." }, { status: 400 });
  }
  if (!checkOwnerPhrase(parsed.data.phrase ?? "")) {
    log.warn({ event: "owner_pass_rejected", route: "owner" });
    return NextResponse.json({ error: "That phrase isn't right." }, { status: 403 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(OWNER_COOKIE, ownerToken()!, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
  });
  return res;
}
