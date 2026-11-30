/**
 * Who may see or change a company's audits (checked on the server for every
 * page and API route).
 *
 * Read (view a snapshot, its progress and results):
 *   the owner account; the browser that ran an unclaimed snapshot (private owner
 *   token in an httpOnly cookie); anyone for "public" brands (the sample report
 *   and saved demo backups); anyone with the link for "legacy" audits made before
 *   accounts existed; admins.
 * Write (confirm facts, deep audit, action cards, drafts, export, re-audit, share):
 *   a signed-in owner. An unclaimed snapshot (from this browser, or legacy) is
 *   claimed by the account that continues it. Public brands are read-only.
 *
 * With MARCO_ACCOUNTS=off (lib/accounts.ts) there are no accounts: the browser whose
 * owner token started a snapshot can read and write that company's whole flow, no
 * other browser can open it, and admins are browsers unlocked with MARCO_ADMIN_KEY.
 */
import { createHash, randomBytes } from "node:crypto";
import { accountsOn, browserActorId } from "@/lib/accounts";
import { ADMIN_COOKIE, isAdminCookie } from "@/lib/admin-key";
import { currentUser, isAdmin, requestCookies, userFromRequest, type User } from "@/lib/auth";
import { log } from "@/lib/log";
import { storeBackend, updateStore } from "@/lib/store";
import type { Brand } from "@/lib/types";

/** The browser's private owner token for snapshots run before signing in. */
export const BROWSER_TOKEN_COOKIE = "marco_browser";
export const BROWSER_TOKEN_MAX_AGE = 60 * 60 * 24 * 90;

/**
 * `actorId` is who made a change, for records keyed by person (share links, feedback):
 * the signed-in user, or with accounts off a stable id for this browser's owner token.
 */
export type Viewer = { user: User | null; tokenHash: string | null; admin: boolean; actorId: string | null };
export type Access = "ok" | "login" | "forbidden";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function viewerFrom(user: User | null, token: string | undefined, adminCookie?: string): Viewer {
  const tokenHash = token ? hashToken(token) : null;
  if (!accountsOn()) {
    return { user: null, tokenHash, admin: isAdminCookie(adminCookie), actorId: tokenHash ? browserActorId(tokenHash) : null };
  }
  return { user, tokenHash, admin: isAdmin(user), actorId: user?.id ?? null };
}

export async function viewerFromRequest(request: Request): Promise<Viewer> {
  const cookies = requestCookies(request).getAll();
  const token = cookies.find((c) => c.name === BROWSER_TOKEN_COOKIE)?.value;
  const admin = cookies.find((c) => c.name === ADMIN_COOKIE)?.value;
  return viewerFrom(await userFromRequest(request), token, admin);
}

/** For server components and pages. */
export async function currentViewer(): Promise<Viewer> {
  const { cookies } = await import("next/headers");
  const jar = await cookies();
  return viewerFrom(await currentUser(), jar.get(BROWSER_TOKEN_COOKIE)?.value, jar.get(ADMIN_COOKIE)?.value);
}

/** Made before accounts existed: no owner and no browser token. */
export function isLegacy(brand: Pick<Brand, "ownerId" | "ownerTokenHash" | "visibility">): boolean {
  return !brand.ownerId && !brand.ownerTokenHash && brand.visibility !== "public";
}

export function readAccess(brand: Brand, viewer: Viewer): Access {
  if (viewer.admin || brand.visibility === "public") return "ok";
  if (brand.ownerId) return brand.ownerId === viewer.user?.id ? "ok" : "forbidden";
  if (isLegacy(brand)) return "ok";
  return brand.ownerTokenHash && brand.ownerTokenHash === viewer.tokenHash ? "ok" : "forbidden";
}

export function writeAccess(brand: Brand, viewer: Viewer): Access {
  if (!accountsOn()) return browserWriteAccess(brand, viewer);
  if (viewer.admin) return viewer.user ? "ok" : "login";
  if (brand.visibility === "public") return "forbidden";
  if (brand.ownerId) {
    if (!viewer.user) return "login";
    return brand.ownerId === viewer.user.id ? "ok" : "forbidden";
  }
  const mine = isLegacy(brand) || (Boolean(brand.ownerTokenHash) && brand.ownerTokenHash === viewer.tokenHash);
  if (!mine) return "forbidden";
  return viewer.user ? "ok" : "login";
}

/** Accounts off: the owner-token browser (or an unlocked admin) may change everything; nobody else. */
function browserWriteAccess(brand: Brand, viewer: Viewer): Access {
  if (viewer.admin) return "ok";
  if (brand.visibility === "public" || brand.ownerId || !viewer.tokenHash) return "forbidden";
  // A pre-accounts ("legacy") company becomes this browser's when it continues it.
  if (isLegacy(brand)) return "ok";
  return brand.ownerTokenHash === viewer.tokenHash ? "ok" : "forbidden";
}

/** Does this viewer own the company (for owner-only buttons such as Share and feedback)? */
export function ownsBrand(brand: Brand, viewer: Viewer): boolean {
  if (brand.visibility === "public") return false;
  if (viewer.user && brand.ownerId === viewer.user.id) return true;
  return !accountsOn() && !brand.ownerId && Boolean(viewer.tokenHash) && brand.ownerTokenHash === viewer.tokenHash;
}

/** Accounts off: a legacy company is attached to the browser that continues it. */
export async function claimBrandForBrowser(brandId: string, tokenHash: string): Promise<boolean> {
  return updateStore({ brandId }, (data) => {
    const b = data.brands.find((x) => x.id === brandId);
    if (!b || !isLegacy(b)) return false;
    b.ownerTokenHash = tokenHash;
    return true;
  });
}

/** Attaches an unclaimed brand to an account. Never takes a brand someone else owns. */
export async function claimBrand(brandId: string, user: User): Promise<boolean> {
  return updateStore({ brandId }, (data) => {
    const b = data.brands.find((x) => x.id === brandId);
    if (!b || b.ownerId || b.visibility === "public") return false;
    b.ownerId = user.id;
    b.ownerTokenHash = null;
    return true;
  });
}

/** After signing in: every snapshot this browser ran without an account now belongs to the account. */
export async function claimBrowserBrands(user: User, tokenHash: string | null): Promise<number> {
  if (!tokenHash) return 0;
  let n = 0;
  for (const id of await storeBackend().brandIdsWithToken(tokenHash)) {
    if (await claimBrand(id, user).catch(() => false)) n++;
  }
  if (n) log.info({ event: "snapshots_claimed", message: `${n}` });
  return n;
}
