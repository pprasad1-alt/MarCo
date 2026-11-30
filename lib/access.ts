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
 */
import { createHash, randomBytes } from "node:crypto";
import { currentUser, isAdmin, requestCookies, userFromRequest, type User } from "@/lib/auth";
import { log } from "@/lib/log";
import { storeBackend, updateStore } from "@/lib/store";
import type { Brand } from "@/lib/types";

/** The browser's private owner token for snapshots run before signing in. */
export const BROWSER_TOKEN_COOKIE = "marco_browser";
export const BROWSER_TOKEN_MAX_AGE = 60 * 60 * 24 * 90;

export type Viewer = { user: User | null; tokenHash: string | null; admin: boolean };
export type Access = "ok" | "login" | "forbidden";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

function viewerFrom(user: User | null, token: string | undefined): Viewer {
  return { user, tokenHash: token ? hashToken(token) : null, admin: isAdmin(user) };
}

export async function viewerFromRequest(request: Request): Promise<Viewer> {
  const token = requestCookies(request)
    .getAll()
    .find((c) => c.name === BROWSER_TOKEN_COOKIE)?.value;
  return viewerFrom(await userFromRequest(request), token);
}

/** For server components and pages. */
export async function currentViewer(): Promise<Viewer> {
  const { cookies } = await import("next/headers");
  const token = (await cookies()).get(BROWSER_TOKEN_COOKIE)?.value;
  return viewerFrom(await currentUser(), token);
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
