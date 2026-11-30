/**
 * Accounts and ownership, through the real API route handlers (mock sign-in, mock data).
 * User B must never read or change user A's audits, facts, actions, drafts or links.
 */
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as deleteAccount } from "@/app/api/account/delete/route";
import { POST as actionRoute } from "@/app/api/actions/[id]/route";
import { POST as stepRoute } from "@/app/api/audits/[id]/step/route";
import { POST as reauditRoute } from "@/app/api/audits/[id]/reaudit/route";
import { POST as simulateRoute } from "@/app/api/audits/[id]/simulate/route";
import { POST as backupRoute } from "@/app/api/audits/[id]/backup/route";
import { POST as deepRoute } from "@/app/api/audits/route";
import { POST as signInRoute } from "@/app/api/auth/signin/route";
import { POST as factsRoute } from "@/app/api/brands/[id]/facts/route";
import { POST as addFactRoute } from "@/app/api/brands/[id]/facts/add/route";
import { POST as issueRoute } from "@/app/api/issues/[id]/route";
import { POST as revokeRoute } from "@/app/api/share/revoke/route";
import { POST as shareRoute } from "@/app/api/share/route";
import { POST as snapshotRoute } from "@/app/api/snapshot/route";
import { BROWSER_TOKEN_COOKIE, hashToken, readAccess, writeAccess, type Viewer } from "@/lib/access";
import { spendFreeAllowance } from "@/lib/allowances";
import { MOCK_SESSION_COOKIE, mockSessionValue, mockUserId, safeNextPath, userFromCookies } from "@/lib/auth";
import { openSharedSnapshot } from "@/lib/share";
import { getSnapshotBundle, readStore, storeBackend } from "@/lib/store";
import type { Brand } from "@/lib/types";

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "marco-access-"));
  vi.stubEnv("MARCO_DATA_DIR", dir);
  for (const k of ["GEMINI_API_KEY", "TAVILY_API_KEY", "SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "MARCO_ADMIN_EMAILS"]) vi.stubEnv(k, "");
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const A = "founder-a@example.com";
const B = "someone-b@example.com";
const session = (email: string) => `${MOCK_SESSION_COOKIE}=${mockSessionValue(email)}`;
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;
const req = (url: string, cookie: string, body?: unknown) =>
  new Request(`http://localhost${url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const browserCookie = (res: Response) => res.headers.get("set-cookie")?.match(new RegExp(`${BROWSER_TOKEN_COOKIE}=([^;]+)`))?.[1];

async function runToEnd(auditId: string, cookie: string) {
  for (let i = 0; i < 60; i++) {
    const s = await (await stepRoute(req(`/api/audits/${auditId}/step`, cookie), ctx(auditId))).json();
    if (s.status === "done") return s;
    if (s.status === "failed" || s.error) throw new Error(JSON.stringify(s));
  }
  throw new Error("didn't finish");
}

describe("accounts and ownership", () => {
  let snapshotId: string;
  let brandId: string;
  let browserA: string;
  let deepId: string;
  let actionId: string;
  let issueId: string;

  it("an anonymous snapshot belongs to the browser that ran it (private httpOnly token)", async () => {
    const res = await snapshotRoute(req("/api/snapshot", "", { url: "https://flowops.example.com" }));
    expect(res.status).toBe(201);
    snapshotId = (await res.json()).auditId;
    const token = browserCookie(res)!;
    expect(token).toBeTruthy();
    expect(res.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    browserA = `${BROWSER_TOKEN_COOKIE}=${token}`;
    await runToEnd(snapshotId, browserA);
    const bundle = (await getSnapshotBundle(snapshotId))!;
    brandId = bundle.brand!.id;
    expect(bundle.brand).toMatchObject({ ownerId: null, ownerTokenHash: hashToken(token) });
    // The token itself is never stored.
    expect(JSON.stringify(await readStore({ brandId }))).not.toContain(token);
    // Another browser can't run or read it.
    expect((await stepRoute(req(`/api/audits/${snapshotId}/step`, ""), ctx(snapshotId))).status).toBe(403);
  });

  it("continuing needs an account; signing in claims the browser's snapshot", async () => {
    const review = { decisions: [{ id: "x", decision: "confirm", value: "x" }] };
    expect((await factsRoute(req(`/api/brands/${brandId}/facts`, browserA, review), ctx(brandId))).status).toBe(401);
    const signIn = await signInRoute(req("/api/auth/signin", browserA, { email: A, next: `/snapshot/${snapshotId}/facts` }));
    expect(await signIn.json()).toMatchObject({ signedIn: true, next: `/snapshot/${snapshotId}/facts` });
    expect((await getSnapshotBundle(snapshotId))!.brand).toMatchObject({ ownerId: mockUserId(A), ownerTokenHash: null });
  });

  it("the owner can confirm facts, run a deep audit and work on a correction", async () => {
    const cookie = `${browserA}; ${session(A)}`;
    const facts = (await getSnapshotBundle(snapshotId))!.facts;
    const review = { decisions: facts.map((f) => ({ id: f.id, decision: "confirm", value: f.value })) };
    expect((await factsRoute(req(`/api/brands/${brandId}/facts`, cookie, review), ctx(brandId))).status).toBe(200);
    const deep = await deepRoute(req("/api/audits", cookie, { snapshotId, focusArea: "pricing_plans" }));
    expect(deep.status).toBe(201);
    deepId = (await deep.json()).auditId;
    await runToEnd(deepId, session(A));
    const bundle = (await getSnapshotBundle(deepId))!;
    const action = bundle.actions.find((a) => a.outcome === "correction")!;
    actionId = action.id;
    issueId = bundle.issues[0].id;
    expect((await actionRoute(req(`/api/actions/${actionId}`, session(A), { op: "approve" }), ctx(actionId))).status).toBe(200);
  });

  it("user B can't read or change user A's audit, facts, actions, drafts or issues through any route", async () => {
    const b = session(B);
    const facts = (await getSnapshotBundle(snapshotId))!.facts;
    const statuses = [
      (await stepRoute(req(`/api/audits/${snapshotId}/step`, b), ctx(snapshotId))).status,
      (await stepRoute(req(`/api/audits/${deepId}/step`, b), ctx(deepId))).status,
      (await simulateRoute(req(`/api/audits/${deepId}/simulate`, b), ctx(deepId))).status,
      (await factsRoute(req(`/api/brands/${brandId}/facts`, b, { decisions: facts.map((f) => ({ id: f.id, decision: "reject", value: f.value })) }), ctx(brandId))).status,
      (await deepRoute(req("/api/audits", b, { snapshotId, focusArea: "use_cases_customers" }))).status,
      (await reauditRoute(req(`/api/audits/${deepId}/reaudit`, b), ctx(deepId))).status,
      (await actionRoute(req(`/api/actions/${actionId}`, b, { op: "publish" }), ctx(actionId))).status,
      (await actionRoute(req(`/api/actions/${actionId}`, b, { op: "save", text: "Hacked.", links: [] }), ctx(actionId))).status,
      (await issueRoute(req(`/api/issues/${issueId}`, b, { dismissed: true }), ctx(issueId))).status,
      (await shareRoute(req("/api/share", b, { auditId: snapshotId }))).status,
      (await backupRoute(req(`/api/audits/${snapshotId}/backup`, b), ctx(snapshotId))).status,
      (await addFactRoute(req(`/api/brands/${brandId}/facts/add`, b, { value: "Planted fact", focusArea: "pricing_plans" }), ctx(brandId))).status,
    ];
    expect(statuses).toEqual(Array(statuses.length).fill(403));
    // Nothing changed.
    const after = (await getSnapshotBundle(deepId))!;
    expect(after.facts.every((f) => f.confirmed && !f.rejected)).toBe(true);
    expect(after.facts.some((f) => f.value === "Planted fact")).toBe(false);
    expect(after.actions.find((a) => a.id === actionId)!.status).toBe("Approved");
    expect(after.drafts.some((d) => d.text === "Hacked.")).toBe(false);
    expect(after.issues.find((i) => i.id === issueId)!.rejectedByUser).toBeFalsy();
    expect((await readStore({ brandId })).audits.filter((a) => a.type !== "snapshot")).toHaveLength(1);
  });

  it("signed out, the owner's audits ask for sign-in; unknown ids are 'not found'", async () => {
    expect((await actionRoute(req(`/api/actions/${actionId}`, ""), ctx(actionId))).status).toBe(401);
    expect((await stepRoute(req(`/api/audits/${deepId}/step`, ""), ctx(deepId))).status).toBe(401);
    expect((await actionRoute(req("/api/actions/nope", session(A), { op: "approve" }), ctx("nope"))).status).toBe(404);
  });

  it("share links show only public-source findings, and stop working when turned off", async () => {
    const res = await shareRoute(req("/api/share", session(A), { auditId: snapshotId }));
    expect(res.status).toBe(201);
    const { url } = await res.json();
    const token = url.split("/s/")[1];
    expect(token.length).toBeGreaterThanOrEqual(40);
    // Deep audits can't be shared.
    expect((await shareRoute(req("/api/share", session(A), { auditId: deepId }))).status).toBe(400);

    const view = await openSharedSnapshot(token);
    if (!view.ok) throw new Error(view.reason);
    const findings = view.results.answers.flatMap((a) => a.findings);
    expect(findings.length).toBeGreaterThan(0);
    expect(findings.every((f) => f.potential)).toBe(true); // no confirmed facts
    expect(view.results.scorecard.find((m) => m.id === "verified-accuracy")!.total).toBe(0);

    // Someone else can't turn it off; the owner can, and then it's gone.
    const id = hashToken(token);
    expect((await revokeRoute(req("/api/share/revoke", session(B), { id }))).status).toBe(404);
    expect((await revokeRoute(req("/api/share/revoke", session(A), { id }))).status).toBe(200);
    expect(await openSharedSnapshot(token)).toEqual({ ok: false, reason: "revoked" });
  });

  it("share links expire after 30 days", async () => {
    const { url } = await (await shareRoute(req("/api/share", session(A), { auditId: snapshotId }))).json();
    const token = url.split("/s/")[1];
    expect((await openSharedSnapshot(token, new Date(Date.now() + 29 * 86_400_000))).ok).toBe(true);
    expect(await openSharedSnapshot(token, new Date(Date.now() + 31 * 86_400_000))).toEqual({ ok: false, reason: "expired" });
    expect(await openSharedSnapshot("not-a-real-token-at-all-xxxxxxxx")).toEqual({ ok: false, reason: "not_found" });
  });

  it("deleting an account removes its data and nothing else", async () => {
    const other = await snapshotRoute(req("/api/snapshot", session(B), { url: "https://b-company.example.com" }));
    const otherId = (await other.json()).auditId;
    expect((await deleteAccount(req("/api/account/delete", session(A), { confirm: "nope" }))).status).toBe(400);
    const res = await deleteAccount(req("/api/account/delete", session(A), { confirm: "DELETE" }));
    expect(await res.json()).toMatchObject({ ok: true, companiesDeleted: 1 });
    expect(await getSnapshotBundle(snapshotId)).toBeNull();
    expect(await getSnapshotBundle(deepId)).toBeNull();
    expect(await storeBackend().listShareLinks(mockUserId(A))).toEqual([]);
    expect(await getSnapshotBundle(otherId)).not.toBeNull();
  });
});

describe("access rules", () => {
  const brand = (b: Partial<Brand>): Brand => ({
    id: "b",
    url: "https://x.example/",
    name: "X",
    category: "c",
    competitors: [],
    ownerId: null,
    createdAt: "2026-11-30T00:00:00.000Z",
    ...b,
  });
  const viewer = (v: Partial<Viewer>): Viewer => ({ user: null, tokenHash: null, admin: false, actorId: null, ...v });
  const alice = { id: "u-alice", email: "a@x.com" };

  it("public samples and demo backups: anyone can view, nobody but an admin can change", () => {
    const pub = brand({ visibility: "public" });
    expect(readAccess(pub, viewer({}))).toBe("ok");
    expect(writeAccess(pub, viewer({ user: alice }))).toBe("forbidden");
    expect(writeAccess(pub, viewer({ user: alice, admin: true }))).toBe("ok");
  });

  it("audits from before accounts existed: viewable by link, claimed by whoever signs in to continue", () => {
    const legacy = brand({});
    expect(readAccess(legacy, viewer({}))).toBe("ok");
    expect(writeAccess(legacy, viewer({}))).toBe("login");
    expect(writeAccess(legacy, viewer({ user: alice }))).toBe("ok");
  });

  it("an unclaimed snapshot is only for the browser that ran it", () => {
    const mine = brand({ ownerTokenHash: "h1" });
    expect(readAccess(mine, viewer({ tokenHash: "h1" }))).toBe("ok");
    expect(readAccess(mine, viewer({ tokenHash: "h2" }))).toBe("forbidden");
    expect(writeAccess(mine, viewer({ tokenHash: "h2", user: alice }))).toBe("forbidden");
  });

  it("sign-in sessions can't be forged, and sign-in only returns to this site", async () => {
    const forged = `${Buffer.from(JSON.stringify({ id: "u", email: "x@y.z" })).toString("base64url")}.bad-signature`;
    expect(await userFromCookies({ getAll: () => [{ name: MOCK_SESSION_COOKIE, value: forged }] })).toBeNull();
    expect(safeNextPath("//evil.example")).toBe("/account");
    expect(safeNextPath("https://evil.example")).toBe("/account");
    expect(safeNextPath("/snapshot/1/facts")).toBe("/snapshot/1/facts");
  });

  it("mock sign-in is never available on a production site unless explicitly allowed", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { authKind } = await import("@/lib/auth");
    expect(authKind()).toBe("off");
    vi.stubEnv("NODE_ENV", "test");
  });
});

describe("free-account allowances", () => {
  it("one live deep audit per free account; mock runs and admins don't count", async () => {
    const v = viewer({ user: { id: "u-free", email: "free@x.com" } });
    expect((await spendFreeAllowance(v, "deepAudits", false)).ok).toBe(true); // mock
    expect((await spendFreeAllowance(v, "deepAudits", true)).ok).toBe(true);
    const second = await spendFreeAllowance(v, "deepAudits", true);
    expect(second).toMatchObject({ ok: false });
    expect(!second.ok && second.message).toMatch(/1 deep audit/);
    expect((await spendFreeAllowance({ ...v, admin: true }, "deepAudits", true)).ok).toBe(true);
    // Drafts and re-audits are separate allowances.
    expect((await spendFreeAllowance(v, "drafts", true)).ok).toBe(true);
    expect((await spendFreeAllowance(v, "reaudits", true)).ok).toBe(true);
    expect(await storeBackend().getUsage("u-free")).toEqual({ deepAudits: 1, drafts: 1, reaudits: 1 });
  });
});

function viewer(v: Partial<Viewer>): Viewer {
  return { user: null, tokenHash: null, admin: false, actorId: null, ...v };
}
