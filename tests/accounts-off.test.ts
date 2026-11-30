/**
 * MARCO_ACCOUNTS=off: no sign-in. The browser whose private owner token started a
 * snapshot owns that company's whole flow; any other browser gets "no access";
 * admin routes need MARCO_ADMIN_KEY (unlocked once per browser). Through the real
 * route handlers, with mock data.
 */
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as actionRoute } from "@/app/api/actions/[id]/route";
import { POST as prospectsRoute } from "@/app/api/admin/prospects/route";
import { POST as unlockRoute, UNLOCK_ATTEMPTS_PER_HOUR } from "@/app/api/admin/unlock/route";
import { POST as stepRoute } from "@/app/api/audits/[id]/step/route";
import { POST as reauditRoute } from "@/app/api/audits/[id]/reaudit/route";
import { POST as backupRoute } from "@/app/api/audits/[id]/backup/route";
import { POST as deepRoute } from "@/app/api/audits/route";
import { POST as signInRoute } from "@/app/api/auth/signin/route";
import { POST as deleteAccountRoute } from "@/app/api/account/delete/route";
import { POST as factsRoute } from "@/app/api/brands/[id]/facts/route";
import { POST as addFactRoute } from "@/app/api/brands/[id]/facts/add/route";
import { POST as feedbackRoute } from "@/app/api/feedback/route";
import { POST as issueRoute } from "@/app/api/issues/[id]/route";
import { POST as revokeRoute } from "@/app/api/share/revoke/route";
import { POST as shareRoute } from "@/app/api/share/route";
import { POST as snapshotRoute } from "@/app/api/snapshot/route";
import { BROWSER_TOKEN_COOKIE, hashToken, ownsBrand, readAccess, viewerFrom, writeAccess } from "@/lib/access";
import { accountsOn, browserActorId } from "@/lib/accounts";
import { ADMIN_COOKIE, adminCookieValue, checkAdminKey, isAdminCookie } from "@/lib/admin-key";
import { spendFreeAllowance } from "@/lib/allowances";
import { authKind, MOCK_SESSION_COOKIE, mockSessionValue, userFromCookies } from "@/lib/auth";
import { openSharedSnapshot } from "@/lib/share";
import { getSnapshotBundle, readStore, updateStore } from "@/lib/store";

const ADMIN_KEY = "correct horse battery staple";
let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "marco-accounts-off-"));
  vi.stubEnv("MARCO_DATA_DIR", dir);
  vi.stubEnv("MARCO_ACCOUNTS", "off");
  vi.stubEnv("MARCO_ADMIN_KEY", ADMIN_KEY);
  for (const k of ["GEMINI_API_KEY", "TAVILY_API_KEY", "SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "MARCO_ADMIN_EMAILS"]) vi.stubEnv(k, "");
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;
const req = (url: string, cookie: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://localhost${url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const cookieValue = (res: Response, name: string) => res.headers.get("set-cookie")?.match(new RegExp(`${name}=([^;]+)`))?.[1];

async function runToEnd(auditId: string, cookie: string) {
  for (let i = 0; i < 60; i++) {
    const s = await (await stepRoute(req(`/api/audits/${auditId}/step`, cookie), ctx(auditId))).json();
    if (s.status === "done") return s;
    if (s.status === "failed" || s.error) throw new Error(JSON.stringify(s));
  }
  throw new Error("didn't finish");
}

describe("the switch", () => {
  it("is off by default and only 'on' turns accounts on", () => {
    vi.stubEnv("MARCO_ACCOUNTS", "");
    expect(accountsOn()).toBe(false);
    vi.stubEnv("MARCO_ACCOUNTS", "yes");
    expect(accountsOn()).toBe(false);
    vi.stubEnv("MARCO_ACCOUNTS", " ON ");
    expect(accountsOn()).toBe(true);
    vi.stubEnv("MARCO_ACCOUNTS", "off");
    expect(accountsOn()).toBe(false);
  });

  it("turns sign-in off: no sign-in kind, no user from any cookie, sign-in and delete-account routes closed", async () => {
    expect(authKind()).toBe("off");
    // Even a valid mock session (from before the switch) is ignored.
    expect(await userFromCookies({ getAll: () => [{ name: MOCK_SESSION_COOKIE, value: mockSessionValue("a@x.com") }] })).toBeNull();
    expect((await signInRoute(req("/api/auth/signin", "", { email: "a@x.com" }))).status).toBe(503);
    expect((await deleteAccountRoute(req("/api/account/delete", "", { confirm: "DELETE" }))).status).toBe(404);
  });
});

describe("the owner-token browser runs the whole flow; other browsers get no access", () => {
  let snapshotId: string;
  let brandId: string;
  let browserA: string;
  let tokenA: string;
  let deepId: string;
  let actionId: string;
  let issueId: string;
  const browserB = `${BROWSER_TOKEN_COOKIE}=someone-elses-token`;

  it("starting a snapshot gives this browser its private owner token", async () => {
    const res = await snapshotRoute(req("/api/snapshot", "", { url: "https://flowops.example.com" }));
    expect(res.status).toBe(201);
    snapshotId = (await res.json()).auditId;
    tokenA = cookieValue(res, BROWSER_TOKEN_COOKIE)!;
    expect(res.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    browserA = `${BROWSER_TOKEN_COOKIE}=${tokenA}`;
    await runToEnd(snapshotId, browserA);
    const bundle = (await getSnapshotBundle(snapshotId))!;
    brandId = bundle.brand!.id;
    expect(bundle.brand).toMatchObject({ ownerId: null, ownerTokenHash: hashToken(tokenA) });
  });

  it("confirm facts, add a fact, deep audit, action card, draft, approve, export and mark published: no sign-in asked", async () => {
    const facts = (await getSnapshotBundle(snapshotId))!.facts;
    const review = { decisions: facts.map((f) => ({ id: f.id, decision: "confirm", value: f.value })) };
    expect((await factsRoute(req(`/api/brands/${brandId}/facts`, browserA, review), ctx(brandId))).status).toBe(200);
    expect((await addFactRoute(req(`/api/brands/${brandId}/facts/add`, browserA, { value: "Founded in 2021", focusArea: "company_credibility" }), ctx(brandId))).status).toBe(201);

    const deep = await deepRoute(req("/api/audits", browserA, { snapshotId, focusArea: "pricing_plans" }));
    expect(deep.status).toBe(201);
    deepId = (await deep.json()).auditId;
    await runToEnd(deepId, browserA);

    const bundle = (await getSnapshotBundle(deepId))!;
    const action = bundle.actions.find((a) => a.outcome === "correction")!;
    actionId = action.id;
    issueId = bundle.issues[0].id;
    for (const op of ["approve", "export", "publish"] as const) {
      const res = await actionRoute(req(`/api/actions/${actionId}`, browserA, { op }), ctx(actionId));
      expect(res.status, op).toBe(200);
    }
    expect((await getSnapshotBundle(deepId))!.actions.find((a) => a.id === actionId)!.status).toBe("Published");
    expect((await issueRoute(req(`/api/issues/${issueId}`, browserA, { dismissed: true }), ctx(issueId))).status).toBe(200);
    // Still nobody's account: the company stays with the browser.
    expect((await getSnapshotBundle(deepId))!.brand).toMatchObject({ ownerId: null, ownerTokenHash: hashToken(tokenA) });
  });

  it("feedback, share links (and turning them off) and a re-audit work for the owner-token browser", async () => {
    const fb = await feedbackRoute(req("/api/feedback", browserA, { auditId: deepId, findingId: issueId, verdict: "yes" }));
    expect(fb.status).toBe(200);

    const share = await shareRoute(req("/api/share", browserA, { auditId: snapshotId }));
    expect(share.status).toBe(201);
    const url: string = (await share.json()).url;
    const token = url.split("/s/")[1];
    expect(await openSharedSnapshot(token)).toMatchObject({ ok: true });
    const id = hashToken(token);
    // Another browser can't turn it off; the owner can.
    expect((await revokeRoute(req("/api/share/revoke", browserB, { id }))).status).toBe(404);
    expect((await revokeRoute(req("/api/share/revoke", browserA, { id }))).status).toBe(200);
    expect(await openSharedSnapshot(token)).toMatchObject({ ok: false });

    const re = await reauditRoute(req(`/api/audits/${deepId}/reaudit`, browserA), ctx(deepId));
    expect(re.status).toBe(201);
    await runToEnd((await re.json()).auditId, browserA);
  });

  it("another browser (or no cookie) gets 'no access' on every read and write", async () => {
    const facts = (await getSnapshotBundle(snapshotId))!.facts;
    for (const cookie of [browserB, ""]) {
      const statuses = [
        (await stepRoute(req(`/api/audits/${snapshotId}/step`, cookie), ctx(snapshotId))).status,
        (await stepRoute(req(`/api/audits/${deepId}/step`, cookie), ctx(deepId))).status,
        (await factsRoute(req(`/api/brands/${brandId}/facts`, cookie, { decisions: facts.map((f) => ({ id: f.id, decision: "reject", value: f.value })) }), ctx(brandId))).status,
        (await addFactRoute(req(`/api/brands/${brandId}/facts/add`, cookie, { value: "Planted fact", focusArea: "pricing_plans" }), ctx(brandId))).status,
        (await deepRoute(req("/api/audits", cookie, { snapshotId, focusArea: "use_cases_customers" }))).status,
        (await reauditRoute(req(`/api/audits/${deepId}/reaudit`, cookie), ctx(deepId))).status,
        (await actionRoute(req(`/api/actions/${actionId}`, cookie, { op: "save", text: "Hacked.", links: [] }), ctx(actionId))).status,
        (await issueRoute(req(`/api/issues/${issueId}`, cookie, { dismissed: false }), ctx(issueId))).status,
        (await shareRoute(req("/api/share", cookie, { auditId: snapshotId }))).status,
        (await feedbackRoute(req("/api/feedback", cookie, { auditId: deepId, findingId: issueId, verdict: "no" }))).status,
        (await backupRoute(req(`/api/audits/${snapshotId}/backup`, cookie), ctx(snapshotId))).status,
      ];
      expect(statuses, cookie || "no cookie").toEqual(Array(statuses.length).fill(403));
    }
    const after = (await getSnapshotBundle(deepId))!;
    expect(after.facts.some((f) => f.value === "Planted fact")).toBe(false);
    expect(after.drafts.some((d) => d.text === "Hacked.")).toBe(false);
  });

  it("access rules: owner-token browser reads and writes; others can't; public brands stay read-only", async () => {
    const brand = (await getSnapshotBundle(snapshotId))!.brand!;
    const a = viewerFrom(null, tokenA);
    const b = viewerFrom(null, "someone-elses-token");
    expect([readAccess(brand, a), writeAccess(brand, a), ownsBrand(brand, a)]).toEqual(["ok", "ok", true]);
    expect([readAccess(brand, b), writeAccess(brand, b), ownsBrand(brand, b)]).toEqual(["forbidden", "forbidden", false]);
    expect(a.actorId).toBe(browserActorId(hashToken(tokenA)));
    const pub = { ...brand, visibility: "public" as const, ownerTokenHash: null };
    expect([readAccess(pub, b), writeAccess(pub, a)]).toEqual(["ok", "forbidden"]);
    // A company claimed by an account earlier can't be opened without accounts (except by an admin).
    const claimed = { ...brand, ownerId: "u-1", ownerTokenHash: null };
    expect([readAccess(claimed, a), writeAccess(claimed, a)]).toEqual(["forbidden", "forbidden"]);
    const admin = viewerFrom(null, undefined, adminCookieValue()!);
    expect([readAccess(claimed, admin), writeAccess(claimed, admin)]).toEqual(["ok", "ok"]);
  });

  it("a pre-accounts (legacy) company is attached to the browser that continues it", async () => {
    const res = await snapshotRoute(req("/api/snapshot", "", { url: "https://legacy.example.com" }));
    const legacyId = (await res.json()).auditId;
    const legacyToken = `${BROWSER_TOKEN_COOKIE}=${cookieValue(res, BROWSER_TOKEN_COOKIE)}`;
    await runToEnd(legacyId, legacyToken);
    const legacyBrand = (await getSnapshotBundle(legacyId))!.brand!.id;
    await updateStore({ brandId: legacyBrand }, (d) => {
      d.brands.find((b) => b.id === legacyBrand)!.ownerTokenHash = null;
    });
    const facts = (await getSnapshotBundle(legacyId))!.facts;
    const review = { decisions: facts.map((f) => ({ id: f.id, decision: "confirm", value: f.value })) };
    expect((await factsRoute(req(`/api/brands/${legacyBrand}/facts`, browserB, review), ctx(legacyBrand))).status).toBe(200);
    expect((await getSnapshotBundle(legacyId))!.brand!.ownerTokenHash).toBe(hashToken("someone-elses-token"));
    // Now it's that browser's: the first browser can't change it.
    expect((await factsRoute(req(`/api/brands/${legacyBrand}/facts`, browserA, review), ctx(legacyBrand))).status).toBe(403);
  });
});

describe("free allowances count per company per owner token", () => {
  const token = hashToken("allowance-browser");
  const v = viewerFrom(null, "allowance-browser");

  it("one live deep audit, draft and re-audit per company; another company has its own", async () => {
    expect(v.tokenHash).toBe(token);
    expect((await spendFreeAllowance(v, "deepAudits", true, "brand-1")).ok).toBe(true);
    const second = await spendFreeAllowance(v, "deepAudits", true, "brand-1");
    expect(second).toMatchObject({ ok: false });
    expect(!second.ok && second.message).toMatch(/1 deep audit per company/);
    expect((await spendFreeAllowance(v, "deepAudits", true, "brand-2")).ok).toBe(true);
    expect((await spendFreeAllowance(v, "drafts", true, "brand-1")).ok).toBe(true);
    expect((await spendFreeAllowance(v, "reaudits", true, "brand-1")).ok).toBe(true);
    expect((await spendFreeAllowance(v, "reaudits", true, "brand-1")).ok).toBe(false);
    // Another browser on the same company has its own count (the company is only ever one browser's).
    expect((await spendFreeAllowance(viewerFrom(null, "other-browser"), "deepAudits", true, "brand-1")).ok).toBe(true);
  });

  it("mock runs and unlocked admins don't count; no token means no allowance", async () => {
    expect((await spendFreeAllowance(v, "deepAudits", false, "brand-1")).ok).toBe(true);
    const admin = viewerFrom(null, "allowance-browser", adminCookieValue()!);
    expect((await spendFreeAllowance(admin, "deepAudits", true, "brand-1")).ok).toBe(true);
    expect((await spendFreeAllowance(viewerFrom(null, undefined), "deepAudits", true, "brand-1")).ok).toBe(false);
  });
});

describe("admin pages need MARCO_ADMIN_KEY", () => {
  it("the key check is exact; the cookie holds a keyed fingerprint, never the key", () => {
    expect(checkAdminKey(ADMIN_KEY)).toBe(true);
    expect(checkAdminKey(` ${ADMIN_KEY} `)).toBe(true);
    expect(checkAdminKey("correct horse battery")).toBe(false);
    expect(checkAdminKey("")).toBe(false);
    const cookie = adminCookieValue()!;
    expect(cookie).not.toContain(ADMIN_KEY);
    expect(isAdminCookie(cookie)).toBe(true);
    expect(isAdminCookie(cookie.slice(0, -1) + (cookie.endsWith("0") ? "1" : "0"))).toBe(false);
    expect(isAdminCookie(undefined)).toBe(false);
  });

  it("no key set (or a short one) means nobody can unlock", () => {
    vi.stubEnv("MARCO_ADMIN_KEY", "short");
    expect(adminCookieValue()).toBeNull();
    expect(checkAdminKey("short")).toBe(false);
    expect(isAdminCookie("anything")).toBe(false);
    vi.stubEnv("MARCO_ADMIN_KEY", ADMIN_KEY);
  });

  it("unlocking: wrong key refused, right key sets an httpOnly cookie, lock removes it", async () => {
    const ip = { "x-forwarded-for": "203.0.113.7" };
    expect((await unlockRoute(req("/api/admin/unlock", "", { key: "wrong key entirely" }, ip))).status).toBe(403);
    const ok = await unlockRoute(req("/api/admin/unlock", "", { key: ADMIN_KEY }, ip));
    expect(ok.status).toBe(200);
    expect(cookieValue(ok, ADMIN_COOKIE)).toBe(adminCookieValue());
    expect(ok.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    const lock = await unlockRoute(req("/api/admin/unlock", "", { lock: true }, ip));
    expect(lock.headers.get("set-cookie")).toMatch(new RegExp(`${ADMIN_COOKIE}=;`));
  });

  it("guessing stops at the limit, even with the right key", async () => {
    const ip = { "x-forwarded-for": "198.51.100.9" };
    for (let i = 0; i < UNLOCK_ATTEMPTS_PER_HOUR; i++) {
      expect((await unlockRoute(req("/api/admin/unlock", "", { key: `guess ${i} wrong key` }, ip))).status).toBe(403);
    }
    expect((await unlockRoute(req("/api/admin/unlock", "", { key: ADMIN_KEY }, ip))).status).toBe(429);
  });

  it("admin routes refuse browsers without the unlock; an unlocked browser can use them", async () => {
    const body = { url: "https://prospect.example.com" };
    expect((await prospectsRoute(req("/api/admin/prospects", "", body))).status).toBe(404);
    expect((await prospectsRoute(req("/api/admin/prospects", `${ADMIN_COOKIE}=not-the-cookie`, body))).status).toBe(404);
    const res = await prospectsRoute(req("/api/admin/prospects", `${ADMIN_COOKIE}=${adminCookieValue()}`, body));
    expect(res.status).toBe(201);
    // The prospect belongs to the admin browser's owner token (set now if it had none).
    const auditId = (await res.json()).auditId;
    const token = cookieValue(res, BROWSER_TOKEN_COOKIE)!;
    const brand = (await getSnapshotBundle(auditId))!.brand!;
    expect(brand).toMatchObject({ ownerId: null, ownerTokenHash: hashToken(token) });
    expect(brand.prospectAt).toBeTruthy();
    // Saving demo backups is admin-only too.
    const someone = `${BROWSER_TOKEN_COOKIE}=${token}`;
    await runToEnd(auditId, someone);
    expect((await backupRoute(req(`/api/audits/${auditId}/backup`, someone), ctx(auditId))).status).toBe(403);
    expect((await backupRoute(req(`/api/audits/${auditId}/backup`, `${someone}; ${ADMIN_COOKIE}=${adminCookieValue()}`), ctx(auditId))).status).toBe(200);
  });

  it("the unlock route is closed when accounts are on (admins are signed-in emails then)", async () => {
    vi.stubEnv("MARCO_ACCOUNTS", "on");
    expect((await unlockRoute(req("/api/admin/unlock", "", { key: ADMIN_KEY }))).status).toBe(404);
    // And the admin cookie means nothing with accounts on.
    expect(viewerFrom(null, undefined, adminCookieValue()!).admin).toBe(false);
    vi.stubEnv("MARCO_ACCOUNTS", "off");
    expect(JSON.stringify(await readStore({ brandId: "none" }))).not.toContain(ADMIN_KEY);
  });
});
