import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { runSnapshotToEnd, startDeepAudit, startSnapshot } from "@/lib/audit";
import { applyActionOp } from "@/lib/actions";
import { resolveMode } from "@/lib/mode";
import { createSupabaseBackend } from "@/lib/store-supabase";
import { getSnapshotBundle, storeBackend, updateStore, type StoreData } from "@/lib/store";

/**
 * A tiny in-memory stand-in for Supabase's REST API: the marco_* database functions
 * (same rules as supabase/phase2.sql, which tests/db.pg.test.ts checks on real Postgres)
 * and the few table queries MarCo makes.
 */
function fakeSupabase() {
  const brands = new Map<string, { version: number; data: StoreData }>();
  const settings = new Map<string, string>();
  const shareLinks: Record<string, unknown>[] = [];
  const usage = new Map<string, Record<string, number>>();
  const calls: string[] = [];
  const reply = (status: number, body?: unknown) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const brandOf = (kind: string, id: string) => {
    for (const [brandId, { data }] of brands) {
      const list = kind === "audit" ? data.audits : kind === "action" ? data.actions : data.issues;
      if (list.some((x) => x.id === id)) return brandId;
    }
    return null;
  };
  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const parts = url.pathname.split("/");
    const name = parts.pop()!;
    const isRpc = parts.at(-1) === "rpc";
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    const q = (k: string) => url.searchParams.get(k)?.replace(/^eq\./, "");
    calls.push(`${method} ${isRpc ? "rpc/" : ""}${name}`);
    const h = new Headers(init?.headers);
    if (h.get("apikey") !== "test-secret") return reply(401, { message: "bad key" });
    if (isRpc && name === "marco_brand_of") return reply(200, brandOf(body.p_kind, body.p_id));
    if (isRpc && name === "marco_load") {
      const row = brands.get(body.p_brand_id);
      return reply(200, row ? structuredClone(row) : null);
    }
    if (isRpc && name === "marco_save") {
      const row = brands.get(body.p_brand_id);
      if ((row?.version ?? 0) !== body.p_expected_version) return reply(200, null);
      brands.set(body.p_brand_id, { version: (row?.version ?? 0) + 1, data: structuredClone(body.p_data) });
      return reply(200, (row?.version ?? 0) + 1);
    }
    if (isRpc && name === "marco_use") {
      const u = usage.get(body.p_user) ?? {};
      if ((u[body.p_kind] ?? 0) >= body.p_limit) return reply(200, null);
      u[body.p_kind] = (u[body.p_kind] ?? 0) + 1;
      usage.set(body.p_user, u);
      return reply(200, u[body.p_kind]);
    }
    if (isRpc && name === "marco_delete_user_data") {
      let n = 0;
      for (const [id, { data }] of brands) {
        if (data.brands[0]?.ownerId === body.p_user) {
          brands.delete(id);
          n++;
        }
      }
      return reply(200, n);
    }
    if (name === "settings" && method === "GET") return reply(200, settings.has(q("key")!) ? [{ value: settings.get(q("key")!) }] : []);
    if (name === "settings" && method === "POST") return (settings.set(body.key, body.value), reply(201));
    if (name === "brands" && method === "GET") {
      const owner = q("owner_id");
      const token = q("owner_token_hash");
      const rows = [...brands.values()].map((b) => b.data.brands[0]).filter((b) => (owner ? b.ownerId === owner : !b.ownerId && b.ownerTokenHash === token));
      return reply(200, rows.map((b) => ({ id: b.id })));
    }
    if (name === "share_links" && method === "POST") return (shareLinks.push(body), reply(201));
    if (name === "share_links" && method === "GET") return reply(200, shareLinks.filter((l) => (q("id") ? l.id === q("id") : l.owner_id === q("owner_id"))));
    if (name === "share_links" && method === "PATCH") {
      const hits = shareLinks.filter((l) => l.id === q("id") && l.owner_id === q("owner_id") && !l.revoked_at);
      hits.forEach((l) => (l.revoked_at = body.revoked_at));
      return reply(200, hits);
    }
    if (name === "account_usage") {
      const u = usage.get(q("user_id")!);
      return reply(200, u ? [{ deep_audits: u.deep_audits ?? 0, drafts: u.drafts ?? 0, reaudits: u.reaudits ?? 0 }] : []);
    }
    return reply(404, { message: `unknown route ${name}` });
  };
  return { brands, calls, fetchImpl: fetchImpl as typeof fetch };
}

const MOCK = resolveMode({});

describe("Supabase storage", () => {
  const fake = fakeSupabase();
  beforeAll(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-secret");
    vi.stubGlobal("fetch", fake.fetchImpl);
  });
  afterAll(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("is used when the Supabase settings are present", () => {
    expect(storeBackend().name).toBe("supabase");
  });

  it("runs a whole snapshot and deep audit, and finds everything again by id", async () => {
    const s = await startSnapshot("https://flowops.com", MOCK);
    if (!s.ok) throw new Error(s.error);
    expect((await runSnapshotToEnd(s.auditId, MOCK)).status).toBe("done");
    expect(fake.brands.size).toBe(1);
    expect(fake.brands.get(s.brandId)!.data.audits.map((a) => a.id)).toEqual([s.auditId]);

    await updateStore({ brandId: s.brandId }, (data) => {
      for (const f of data.facts) Object.assign(f, { confirmed: true, confirmedAt: new Date().toISOString() });
      data.brands[0].factsReviewedAt = new Date().toISOString();
    });
    const d = await startDeepAudit(s.auditId, "use_cases_customers", MOCK);
    if (!d.ok) throw new Error(d.error);
    expect((await runSnapshotToEnd(d.auditId, MOCK)).status).toBe("done");

    const bundle = (await getSnapshotBundle(d.auditId))!;
    expect(bundle.runs).toHaveLength(15);
    const action = bundle.actions.find((a) => a.outcome === "correction")!;
    expect(await applyActionOp(action.id, { op: "approve" })).toMatchObject({ ok: true });
  });

  it("returns 'not found' for an unknown id without saving anything", async () => {
    const saves = () => fake.calls.filter((c) => c === "POST rpc/marco_save" || c.startsWith("PATCH")).length;
    const before = saves();
    expect(await getSnapshotBundle("does-not-exist")).toBeNull();
    expect(await applyActionOp("nope", { op: "approve" })).toMatchObject({ ok: false, status: 404 });
    expect(saves()).toBe(before);
  });

  it("never loses a change when two servers save the same brand at once", async () => {
    const serverA = createSupabaseBackend("https://example.supabase.co", "test-secret", fake.fetchImpl);
    const serverB = createSupabaseBackend("https://example.supabase.co", "test-secret", fake.fetchImpl);
    await serverA.update({ newBrandId: "race" }, (d) => {
      d.brands.push({ id: "race", url: "https://race.example.com/", name: "Race", category: "x", competitors: [], ownerId: null, createdAt: new Date().toISOString() });
    });
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        (i % 2 ? serverA : serverB).update({ brandId: "race" }, async (d) => {
          await new Promise((r) => setTimeout(r, Math.random() * 5));
          d.facts.push({ id: `f${i}`, brandId: "race", factType: "other", value: `fact ${i}`, sourceUrl: "https://race.example.com/", confirmed: false, version: 1, confirmedAt: null });
        }),
      ),
    );
    const data = await serverA.read({ brandId: "race" });
    expect(data.facts.map((f) => f.id).sort()).toEqual(Array.from({ length: 10 }, (_, i) => `f${i}`).sort());
  });

  it("sends the secret key only in request headers", async () => {
    const seen: Headers[] = [];
    const spy = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(new Headers(init?.headers));
      return fake.fetchImpl(input, init);
    }) as typeof fetch;
    const b = createSupabaseBackend("https://example.supabase.co/rest/v1/", "test-secret", spy);
    await b.read({ brandId: "race" });
    expect(seen[0].get("apikey")).toBe("test-secret");
    expect(seen[0].get("authorization")).toBeNull(); // only JWT-style keys go in Authorization
  });

  it("share links, free allowances and account deletion go through the database", async () => {
    const b = storeBackend();
    const link = { id: "hash1", brandId: "race", auditId: "a1", ownerId: "user-1", createdAt: "2026-11-29T00:00:00.000Z", expiresAt: "2026-12-29T00:00:00.000Z", revokedAt: null };
    await b.createShareLink(link);
    expect(await b.getShareLink("hash1")).toEqual(link);
    expect(await b.revokeShareLink("hash1", "someone-else")).toBe(false);
    expect(await b.revokeShareLink("hash1", "user-1")).toBe(true);
    expect((await b.getShareLink("hash1"))!.revokedAt).not.toBeNull();
    expect(await b.useAllowance("user-1", "deepAudits", 1)).toBe(true);
    expect(await b.useAllowance("user-1", "deepAudits", 1)).toBe(false);
    expect(await b.getUsage("user-1")).toEqual({ deepAudits: 1, drafts: 0, reaudits: 0 });
    await b.update({ brandId: "race" }, (d) => {
      d.brands[0].ownerId = "user-1";
    });
    expect(await b.brandIdsOwnedBy("user-1")).toEqual(["race"]);
    expect(await b.deleteUserData("user-1")).toBe(1);
    expect(await b.brandIdsOwnedBy("user-1")).toEqual([]);
  });
});
