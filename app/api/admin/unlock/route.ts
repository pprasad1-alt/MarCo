import { NextResponse } from "next/server";
import { z } from "zod";
import { accountsOn } from "@/lib/accounts";
import { ADMIN_COOKIE, ADMIN_COOKIE_MAX_AGE, adminCookieValue, adminKeyConfigured, checkAdminKey } from "@/lib/admin-key";
import { clientIp, counterStore, ipFingerprint } from "@/lib/limits";
import { log } from "@/lib/log";

const Body = z.object({ key: z.string().max(500).optional(), lock: z.boolean().optional() });
/** Tries allowed per network per hour, so the key can't be guessed by trying many. */
export const UNLOCK_ATTEMPTS_PER_HOUR = 10;

/**
 * Unlocks the admin pages in this browser when accounts are off (MARCO_ACCOUNTS=off):
 * checks MARCO_ADMIN_KEY in constant time and sets an httpOnly cookie. `{ lock: true }` removes it.
 */
export async function POST(request: Request) {
  if (accountsOn()) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter the admin key." }, { status: 400 });
  if (parsed.data.lock) {
    const res = NextResponse.json({ ok: true });
    res.cookies.delete(ADMIN_COOKIE);
    return res;
  }
  if (!adminKeyConfigured()) {
    return NextResponse.json({ error: "Admin unlock isn't set up: add MARCO_ADMIN_KEY (12+ characters) in Vercel and redeploy." }, { status: 400 });
  }
  // Count every try before checking it, so guessing stops at the limit whatever is typed.
  const ip = clientIp(request);
  const hour = new Date().toISOString().slice(0, 13);
  const allowed = await counterStore()
    .hit(`admin-unlock:${ip ? ipFingerprint(ip) : "unknown"}:${hour}`, UNLOCK_ATTEMPTS_PER_HOUR, new Date(Date.now() + 2 * 3_600_000))
    .catch(() => true);
  if (!allowed) return NextResponse.json({ error: "Too many tries. Please wait an hour and try again." }, { status: 429 });
  if (!checkAdminKey(parsed.data.key ?? "")) {
    log.warn({ event: "admin_unlock_rejected", route: "admin_unlock" });
    return NextResponse.json({ error: "That key isn't right." }, { status: 403 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, adminCookieValue()!, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: ADMIN_COOKIE_MAX_AGE,
    path: "/",
  });
  return res;
}
