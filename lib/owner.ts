/**
 * Owner pass: lets the site owner test MarCo without hitting the spending caps.
 *
 * Set MARCO_OWNER_KEY (a long secret phrase) in Vercel, open /owner in each
 * browser you use and enter it once. That browser gets an httpOnly cookie
 * holding a keyed fingerprint of the phrase (never the phrase itself), and is
 * exempt from MarCo's own caps. Gemini's own quota still applies.
 * Replaced by MARCO_ADMIN_EMAILS once accounts exist (Phase 2).
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const OWNER_COOKIE = "marco_owner";

function ownerKey(): string | null {
  const k = process.env.MARCO_OWNER_KEY?.trim();
  return k && k.length >= 12 ? k : null;
}

export function ownerPassConfigured(): boolean {
  return ownerKey() !== null;
}

/** The cookie value for a valid pass. */
export function ownerToken(): string | null {
  const key = ownerKey();
  return key ? createHmac("sha256", key).update("marco-owner-pass-v1").digest("hex") : null;
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Does the entered phrase match MARCO_OWNER_KEY? */
export function checkOwnerPhrase(phrase: string): boolean {
  const key = ownerKey();
  return Boolean(key) && same(createHmac("sha256", "cmp").update(phrase.trim()).digest("hex"), createHmac("sha256", "cmp").update(key!).digest("hex"));
}

export function readCookie(request: Request, name: string): string | undefined {
  const raw = request.headers
    .get("cookie")
    ?.split(/;\s*/)
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);
  return raw === undefined ? undefined : decodeURIComponent(raw);
}

/** Is this request from a browser holding a valid owner pass? */
export function isOwner(request: Request): boolean {
  const token = ownerToken();
  const cookie = readCookie(request, OWNER_COOKIE);
  return Boolean(token && cookie && same(cookie, token));
}

/** For pages: does this browser's owner-pass cookie value match? */
export function isOwnerCookie(value: string | undefined): boolean {
  const token = ownerToken();
  return Boolean(token && value && same(value, token));
}
