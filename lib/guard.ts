/**
 * Ownership checks for API routes and pages, in one place.
 *
 * Routes:  const g = await guardRoute(request, { auditId }, "write"); if (!g.ok) return g.response;
 * Pages:   const g = await guardPage({ auditId }, "write", `/audit/${id}/report`); if (g.denied) return <NoAccess />;
 *          (redirects to sign-in when an account is needed; 404 when the record doesn't exist)
 * Writes by a signed-in user claim an unclaimed brand they are allowed to continue.
 */
import { NextResponse } from "next/server";
import { claimBrand, claimBrandForBrowser, currentViewer, isLegacy, readAccess, viewerFromRequest, writeAccess, type Viewer } from "@/lib/access";
import { accountsOn } from "@/lib/accounts";
import { readStore, type StoreKey } from "@/lib/store";
import type { Brand } from "@/lib/types";

/** "view": a read for public companies (samples, demo backups), else a write (the owner's report). */
export type Need = "read" | "write" | "view";

async function brandFor(key: StoreKey): Promise<Brand | null> {
  const data = await readStore(key);
  if ("auditId" in key) {
    const audit = data.audits.find((a) => a.id === key.auditId);
    return (audit && data.brands.find((b) => b.id === audit.brandId)) ?? null;
  }
  if ("actionId" in key) {
    const action = data.actions.find((a) => a.id === key.actionId);
    const issue = action && data.issues.find((i) => i.id === action.issueId);
    const audit = issue && data.audits.find((a) => a.id === issue.auditId);
    return (audit && data.brands.find((b) => b.id === audit.brandId)) ?? null;
  }
  if ("issueId" in key) {
    const issue = data.issues.find((i) => i.id === key.issueId);
    const audit = issue && data.audits.find((a) => a.id === issue.auditId);
    return (audit && data.brands.find((b) => b.id === audit.brandId)) ?? null;
  }
  const id = "brandId" in key ? key.brandId : key.newBrandId;
  return data.brands.find((b) => b.id === id) ?? null;
}

async function decide(key: StoreKey, asked: Need, viewer: Viewer) {
  const brand = await brandFor(key);
  if (!brand) return { result: "missing" as const, brand: null };
  const need = asked === "view" ? (brand.visibility === "public" ? "read" : "write") : asked;
  const access = need === "read" ? readAccess(brand, viewer) : writeAccess(brand, viewer);
  if (access === "ok" && need === "write" && viewer.user && !brand.ownerId && brand.visibility !== "public") {
    await claimBrand(brand.id, viewer.user);
  }
  if (access === "ok" && need === "write" && !viewer.user && !viewer.admin && viewer.tokenHash && isLegacy(brand)) {
    await claimBrandForBrowser(brand.id, viewer.tokenHash);
  }
  return { result: access, brand };
}

export type RouteGuard = { ok: true; viewer: Viewer; brand: Brand } | { ok: false; response: NextResponse };

export async function guardRoute(request: Request, key: StoreKey, need: Need): Promise<RouteGuard> {
  const viewer = await viewerFromRequest(request);
  const { result, brand } = await decide(key, need, viewer);
  if (result === "missing") return { ok: false, response: NextResponse.json({ error: "We couldn't find that. It may have been deleted." }, { status: 404 }) };
  if (result === "login") return { ok: false, response: NextResponse.json({ error: "Sign in to continue.", signIn: true }, { status: 401 }) };
  if (result === "forbidden") return { ok: false, response: NextResponse.json({ error: "You don't have access to this audit." }, { status: 403 }) };
  return { ok: true, viewer, brand: brand! };
}

/**
 * Running an audit's next step: the browser that ran a snapshot may keep it going;
 * deep audits and re-audits need the signed-in owner.
 */
export async function guardAuditStep(request: Request, auditId: string): Promise<RouteGuard> {
  const audit = (await readStore({ auditId })).audits.find((a) => a.id === auditId);
  return guardRoute(request, { auditId }, audit?.type === "snapshot" ? "read" : "write");
}

export type PageGuard = { denied: false; viewer: Viewer; brand: Brand } | { denied: true; viewer: Viewer };

export async function guardPage(key: StoreKey, need: Need, here: string): Promise<PageGuard> {
  const { notFound, redirect } = await import("next/navigation");
  const viewer = await currentViewer();
  const { result, brand } = await decide(key, need, viewer);
  if (result === "missing") notFound();
  if (result === "login") redirect(`/signin?next=${encodeURIComponent(here)}`);
  if (result === "forbidden") return { denied: true, viewer };
  return { denied: false, viewer, brand: brand! };
}

/**
 * Admin-only pages. Not an admin: with accounts off, go to /admin/unlock (then back
 * here); with accounts on, "not found" as before.
 */
export async function requireAdminPage(here: string): Promise<Viewer> {
  const { notFound, redirect } = await import("next/navigation");
  const viewer = await currentViewer();
  if (viewer.admin) return viewer;
  if (!accountsOn()) redirect(`/admin/unlock?next=${encodeURIComponent(here)}`);
  return notFound();
}
