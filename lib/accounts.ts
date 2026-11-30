/**
 * The accounts switch (MARCO_ACCOUNTS = "on" | "off", default "off").
 *
 * off: no sign-in at all. The browser that started a snapshot (its private,
 *      httpOnly owner-token cookie) owns that company's whole flow, and admin
 *      pages unlock with MARCO_ADMIN_KEY on /admin/unlock (lib/admin-key.ts).
 * on:  Supabase sign-in and account ownership, exactly as before.
 *
 * The sign-in code stays in place either way; "off" only stops using it.
 */
import { createHash } from "node:crypto";

export function accountsOn(): boolean {
  return (process.env.MARCO_ACCOUNTS ?? "").trim().toLowerCase() === "on";
}

/** A stable UUID-shaped id from a seed, for tables keyed by uuid (allowances, share links, feedback). */
export function uuidFrom(seed: string): string {
  const h = createHash("sha256").update(seed).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** With accounts off: the id that stands for one browser (from its owner-token hash). */
export function browserActorId(tokenHash: string): string {
  return uuidFrom(`browser:${tokenHash}`);
}

/** With accounts off: free allowances are counted per company per owner token. */
export function browserAllowanceId(tokenHash: string, brandId: string): string {
  return uuidFrom(`allowance:${tokenHash}:${brandId}`);
}
