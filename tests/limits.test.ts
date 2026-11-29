import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as startSnapshotRoute } from "@/app/api/snapshot/route";
import { claimLiveRun, fileCounters, ipFingerprint, supabaseCounters, type CounterStore } from "@/lib/limits";
import { checkOwnerPhrase, isOwner, OWNER_COOKIE, ownerToken } from "@/lib/owner";

const dirs: string[] = [];
beforeEach(() => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "marco-limits-"));
  dirs.push(dir);
  vi.stubEnv("MARCO_DATA_DIR", dir);
  vi.stubEnv("SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const at = (iso: string) => ({ now: new Date(iso), store: fileCounters });

describe("spending caps", () => {
  it("allows 5 live snapshots per network per hour, blocks the 6th politely, and resets the next hour", async () => {
    for (let i = 0; i < 5; i++) expect((await claimLiveRun("snapshot", "203.0.113.7", at("2099-11-29T14:10:00Z"))).ok).toBe(true);
    const sixth = await claimLiveRun("snapshot", "203.0.113.7", at("2099-11-29T14:50:00Z"));
    expect(sixth).toMatchObject({ ok: false, reason: "ip" });
    expect(!sixth.ok && sixth.message).toMatch(/5 live snapshots this hour.*sample report/);
    // Another network isn't affected; the same network can run again next hour.
    expect((await claimLiveRun("snapshot", "198.51.100.2", at("2099-11-29T14:55:00Z"))).ok).toBe(true);
    expect((await claimLiveRun("snapshot", "203.0.113.7", at("2099-11-29T15:01:00Z"))).ok).toBe(true);
  });

  it("caps live snapshots and deep audits per day across all users, separately", async () => {
    vi.stubEnv("MARCO_DAILY_LIVE_LIMIT", "3");
    vi.stubEnv("MARCO_DAILY_DEEP_LIMIT", "1");
    for (let i = 0; i < 3; i++) expect((await claimLiveRun("snapshot", `10.0.0.${i}`, at("2099-11-29T09:00:00Z"))).ok).toBe(true);
    const fourth = await claimLiveRun("snapshot", "10.0.0.9", at("2099-11-29T20:00:00Z"));
    expect(fourth).toMatchObject({ ok: false, reason: "daily" });
    expect(!fourth.ok && fourth.message).toMatch(/today's limit of 3 live snapshots.*midnight UTC/);
    expect((await claimLiveRun("deep", null, at("2099-11-29T20:00:00Z"))).ok).toBe(true);
    expect((await claimLiveRun("deep", null, at("2099-11-29T21:00:00Z"))).ok).toBe(false);
    // A new UTC day starts fresh.
    expect((await claimLiveRun("snapshot", "10.0.0.9", at("2099-11-30T00:01:00Z"))).ok).toBe(true);
  });

  it("a run blocked by the daily cap doesn't use up the network's hourly allowance", async () => {
    vi.stubEnv("MARCO_DAILY_LIVE_LIMIT", "0");
    for (let i = 0; i < 8; i++) expect((await claimLiveRun("snapshot", "203.0.113.9", at("2099-11-29T10:00:00Z"))).ok).toBe(false);
    vi.stubEnv("MARCO_DAILY_LIVE_LIMIT", "30");
    expect((await claimLiveRun("snapshot", "203.0.113.9", at("2099-11-29T10:30:00Z"))).ok).toBe(true);
  });

  it("refund gives the run back (e.g. when the snapshot couldn't start)", async () => {
    vi.stubEnv("MARCO_DAILY_DEEP_LIMIT", "1");
    const first = await claimLiveRun("deep", null, at("2099-11-29T10:00:00Z"));
    if (!first.ok) throw new Error("expected ok");
    await first.refund();
    expect((await claimLiveRun("deep", null, at("2099-11-29T10:05:00Z"))).ok).toBe(true);
  });

  it("if the counters can't be reached, MarCo keeps working (and logs it)", async () => {
    const broken: CounterStore = { hit: async () => Promise.reject(new Error("table missing")), refund: async () => undefined };
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await claimLiveRun("snapshot", "1.2.3.4", { store: broken })).ok).toBe(true);
    expect(errors.mock.calls[0][0]).toMatch(/"event":"caps_unavailable"/);
    errors.mockRestore();
  });

  it("never stores the IP address itself", () => {
    const fp = ipFingerprint("203.0.113.7");
    expect(fp).not.toContain("203");
    expect(fp).toBe(ipFingerprint(" 203.0.113.7 "));
    expect(fp).not.toBe(ipFingerprint("203.0.113.8"));
  });

  it("Supabase counters call the atomic database functions with the server key", async () => {
    const calls: { url: string; body: unknown; headers: Record<string, string> }[] = [];
    const replies = ["3", "null", ""];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)), headers: init.headers as Record<string, string> });
      return new Response(replies.shift(), { status: 200 });
    }) as unknown as typeof fetch;
    const store = supabaseCounters("https://x.supabase.co", "sb_secret_abc", fake);
    expect(await store.hit("day:snapshot:2026-11-29", 30, new Date("2026-12-01T00:00:00Z"))).toBe(true);
    expect(await store.hit("day:snapshot:2026-11-29", 30, new Date("2026-12-01T00:00:00Z"))).toBe(false);
    await store.refund("day:snapshot:2026-11-29");
    expect(calls.map((c) => c.url)).toEqual([
      "https://x.supabase.co/rest/v1/rpc/marco_hit",
      "https://x.supabase.co/rest/v1/rpc/marco_hit",
      "https://x.supabase.co/rest/v1/rpc/marco_refund",
    ]);
    expect(calls[0].body).toEqual({ p_key: "day:snapshot:2026-11-29", p_limit: 30, p_expires_at: "2026-12-01T00:00:00.000Z" });
    expect(calls[0].headers.apikey).toBe("sb_secret_abc");
  });
});

describe("starting live snapshots (route)", () => {
  const request = (ip: string, cookie = "") =>
    new Request("http://localhost/api/snapshot", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": `${ip}, 10.0.0.1`, cookie },
      body: JSON.stringify({ url: "https://acme.example" }),
    });

  it("the 6th live snapshot from one network within an hour gets a polite message with the sample report", async () => {
    vi.stubEnv("GEMINI_API_KEY", "k"); // live mode
    const codes: number[] = [];
    let last: { error?: string; capReached?: boolean } = {};
    for (let i = 0; i < 6; i++) {
      // A fresh browser each time, so only the network cap applies.
      const res = await startSnapshotRoute(request("192.0.2.50"));
      codes.push(res.status);
      last = await res.json();
    }
    expect(codes).toEqual([201, 201, 201, 201, 201, 429]);
    expect(last.capReached).toBe(true);
    expect(last.error).toMatch(/this hour/);
  });

  it("the owner pass is exempt from the caps", async () => {
    vi.stubEnv("GEMINI_API_KEY", "k");
    vi.stubEnv("MARCO_OWNER_KEY", "a long owner phrase for tests");
    const cookie = `${OWNER_COOKIE}=${ownerToken()}`;
    for (let i = 0; i < 7; i++) expect((await startSnapshotRoute(request("192.0.2.60", cookie))).status).toBe(201);
  });

  it("mock mode is never limited", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    for (let i = 0; i < 7; i++) expect((await startSnapshotRoute(request("192.0.2.70"))).status).toBe(201);
  });
});

describe("owner pass", () => {
  it("accepts only the right phrase, and only when one is set", () => {
    expect(checkOwnerPhrase("anything")).toBe(false);
    vi.stubEnv("MARCO_OWNER_KEY", "short");
    expect(ownerToken()).toBeNull(); // too short to be safe: not enabled
    vi.stubEnv("MARCO_OWNER_KEY", "a long owner phrase for tests");
    expect(checkOwnerPhrase("a long owner phrase for tests")).toBe(true);
    expect(checkOwnerPhrase("a long owner phrase for test")).toBe(false);
    const req = (c: string) => new Request("http://x/", { headers: { cookie: c } });
    expect(isOwner(req(`${OWNER_COOKIE}=${ownerToken()}`))).toBe(true);
    expect(isOwner(req(`${OWNER_COOKIE}=forged`))).toBe(false);
    // The cookie never holds the phrase itself.
    expect(ownerToken()).not.toContain("owner phrase");
  });
});
