/**
 * Admin unlock for when accounts are off (MARCO_ACCOUNTS=off): set MARCO_ADMIN_KEY
 * (a long secret phrase) in Vercel and enter it once on /admin/unlock. That browser
 * gets an httpOnly cookie holding a keyed fingerprint of the phrase (never the
 * phrase itself). Both checks compare in constant time.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const ADMIN_COOKIE = "marco_admin";
export const ADMIN_COOKIE_MAX_AGE = 60 * 60 * 24 * 90;
const MIN_LENGTH = 12;

function adminKey(): string | null {
  const k = process.env.MARCO_ADMIN_KEY?.trim();
  return k && k.length >= MIN_LENGTH ? k : null;
}

export function adminKeyConfigured(): boolean {
  return adminKey() !== null;
}

/** The cookie value for a valid unlock, or null when no key is set. */
export function adminCookieValue(): string | null {
  const key = adminKey();
  return key ? createHmac("sha256", key).update("marco-admin-unlock-v1").digest("hex") : null;
}

/** Equal-length digests of both sides, so the comparison takes the same time whatever was typed. */
function same(a: string, b: string): boolean {
  const x = createHmac("sha256", "marco-compare").update(a).digest();
  const y = createHmac("sha256", "marco-compare").update(b).digest();
  return timingSafeEqual(x, y);
}

/** Does the entered phrase match MARCO_ADMIN_KEY? */
export function checkAdminKey(entered: string): boolean {
  const key = adminKey();
  return key !== null && same(entered.trim(), key);
}

/** Is this cookie value a valid admin unlock? */
export function isAdminCookie(value: string | undefined): boolean {
  const expected = adminCookieValue();
  return Boolean(value && expected && same(value, expected));
}
