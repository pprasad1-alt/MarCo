import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as prospectsRoute } from "@/app/api/admin/prospects/route";
import { POST as prospectShareRoute } from "@/app/api/admin/prospects/[id]/share/route";
import { advanceSnapshot } from "@/lib/audit";
import { costPerAudit, evalHistory, feedbackStats, funnel, northStar, priceTest } from "@/lib/admin-metrics";
import { MOCK_SESSION_COOKIE, mockSessionValue } from "@/lib/auth";
import { openSharedSnapshot } from "@/lib/share";
import { getSnapshotBundle, storeBackend, type AdminData } from "@/lib/store";
import { BANNED_SUMMARY_WORDS } from "@/lib/summary";
import type { MarcoEvent } from "@/lib/types";

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "marco-admin-"));
  vi.stubEnv("MARCO_DATA_DIR", dir);
  vi.stubEnv("MARCO_ADMIN_EMAILS", "boss@marco.example, other@marco.example");
  for (const k of ["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "GEMINI_API_KEY"]) vi.stubEnv(k, "");
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const ev = (name: MarcoEvent["name"], createdAt: string, props: MarcoEvent["props"] = {}): MarcoEvent => ({ name, userId: null, props, createdAt });

describe("admin metrics", () => {
  const since7 = "2026-11-23T00:00:00.000Z";
  const since30 = "2026-10-31T00:00:00.000Z";
  const events = [
    ...Array.from({ length: 10 }, () => ev("landing_viewed", "2026-11-29T00:00:00.000Z")),
    ...Array.from({ length: 4 }, () => ev("snapshot_started", "2026-11-29T00:00:00.000Z", { mode: "GEMINI_AUDIT" })),
    ev("snapshot_started", "2026-11-10T00:00:00.000Z", { mode: "GEMINI_AUDIT" }),
    ev("snapshot_started", "2026-11-29T00:00:00.000Z", { mode: "MOCK" }),
    ev("pricing_viewed", "2026-11-29T00:00:00.000Z", { price: 49 }),
    ev("pricing_viewed", "2026-11-29T00:00:00.000Z", { price: 49 }),
    ev("pricing_viewed", "2026-11-29T00:00:00.000Z", { price: 79 }),
    ev("waitlist_joined", "2026-11-29T00:00:00.000Z", { plan: "starter", price: 49, starterPrice: 49 }),
  ];

  it("counts the funnel for 7 and 30 days with step-to-step conversion, leaving out sample runs by default", () => {
    const f7 = funnel(events, since7);
    const f30 = funnel(events, since30);
    expect(f7[0]).toMatchObject({ name: "landing_viewed", count: 10, fromPrevious: null });
    expect(f7[1]).toMatchObject({ name: "snapshot_started", count: 4, fromPrevious: 0.4 });
    expect(f30[1].count).toBe(5);
    expect(funnel(events, since7, true)[1].count).toBe(5); // with the mock run
  });

  it("compares the two Starter prices", () => {
    expect(priceTest(events, since30)).toEqual([
      { price: 49, views: 2, joins: 1, rate: 0.5 },
      { price: 79, views: 1, joins: 0, rate: 0 },
    ]);
  });

  it("averages cost per audit type, the feedback rate and the north star", () => {
    const usage = (cost: number | null) => ({ step: "asking", at: since30, provider: "gemini" as const, purpose: "answer" as const, model: "m", inputTokens: 1, outputTokens: 1, searchQueries: 0, credits: 0, estCostUsd: cost });
    const data: AdminData = {
      audits: [
        { id: "a1", brandId: "b1", type: "snapshot", mode: "GEMINI_AUDIT", createdAt: since30, usage: [usage(0.01), usage(0.01)] },
        { id: "a2", brandId: "b2", type: "snapshot", mode: "GEMINI_AUDIT", createdAt: since30, usage: [usage(0.04), usage(null)] },
        { id: "a3", brandId: "b3", type: "snapshot", mode: "MOCK", createdAt: since30, usage: [] },
      ],
      publishedDrafts: [
        { brandId: "b1", publishedAt: since30 },
        { brandId: "b1", publishedAt: since30 },
        { brandId: "b3", publishedAt: since30 }, // mock company: not active
      ],
      approvedDrafts: [
        // Two revisions of the same correction count once.
        { brandId: "b1", actionId: "x1", approvedAt: since30, claimChecks: [{ claimText: "A.", factId: "f1", sourceUrl: null, supported: true }] },
        { brandId: "b1", actionId: "x1", approvedAt: since30, claimChecks: [{ claimText: "A.", factId: "f1", sourceUrl: null, supported: true }] },
        { brandId: "b2", actionId: "x2", approvedAt: since30, claimChecks: [{ claimText: "B.", factId: null, sourceUrl: "https://b2.example/p", supported: true }] },
        // Not confirmed evidence: an unsupported sentence.
        { brandId: "b2", actionId: "x3", approvedAt: since30, claimChecks: [{ claimText: "C.", factId: null, sourceUrl: null, supported: false }] },
        { brandId: "b3", actionId: "x4", approvedAt: since30, claimChecks: [{ claimText: "D.", factId: "f9", sourceUrl: null, supported: true }] }, // mock
      ],
      feedback: [
        { verdict: "yes", reason: null, createdAt: since30 },
        { verdict: "no", reason: "wrong_label", createdAt: since30 },
        { verdict: "no", reason: "wrong_label", createdAt: since30 },
        { verdict: "no", reason: "other", createdAt: since30 },
      ],
    };
    const snap = costPerAudit(data)[0];
    expect(snap).toMatchObject({ type: "snapshot", audits: 2, averageGeminiCalls: 2, unknownRateCalls: 1 });
    expect(snap.averageUsd).toBeCloseTo(0.03, 6);
    expect(feedbackStats(data)).toEqual({ yes: 1, no: 3, total: 4, topNoReasons: [{ reason: "wrong_label", count: 2 }, { reason: "other", count: 1 }] });
    expect(northStar(data)).toEqual({ approved: 2, approvedPerCompany: 1, published: 2, perCompany: 1, activeCompanies: 2 });
  });

  it("reads the saved eval runs", async () => {
    const runs = await evalHistory();
    expect(runs.length).toBeGreaterThan(0);
    expect(runs[0]).toMatchObject({ falseInaccurate: 0, omissionsAsErrors: 0 });
    expect(runs[0].examples).toBeGreaterThanOrEqual(26);
  });
});

describe("prospect reports", () => {
  const as = (email: string, body?: unknown) =>
    new Request("http://localhost/api/admin/prospects", {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: `${MOCK_SESSION_COOKIE}=${mockSessionValue(email)}` },
      body: body ? JSON.stringify(body) : undefined,
    });

  it("are for admins only", async () => {
    expect((await prospectsRoute(as("founder@example.com", { url: "acme.example" }))).status).toBe(404);
  });

  it("make a dated snapshot, then a private share link and an editable email draft (never sent)", async () => {
    const res = await prospectsRoute(as("boss@marco.example", { url: "https://prospect-co.example" }));
    expect(res.status).toBe(201);
    const { auditId } = await res.json();
    for (let i = 0; i < 20; i++) if ((await advanceSnapshot(auditId)).status === "done") break;
    const bundle = (await getSnapshotBundle(auditId))!;
    expect(bundle.brand!.prospectAt).toBeTruthy();
    expect((await storeBackend().listProspects()).map((p) => p.snapshotId)).toContain(auditId);

    const ctx = { params: Promise.resolve({ id: auditId }) } as never;
    expect((await prospectShareRoute(as("founder@example.com"), ctx)).status).toBe(404);
    const share = await prospectShareRoute(as("boss@marco.example"), ctx);
    const { shareUrl, draft } = await share.json();
    expect((await openSharedSnapshot(shareUrl.split("/s/")[1])).ok).toBe(true);
    expect(draft).toMatch(/^Subject: How Gemini describes FlowOps/);
    expect(draft).toContain(shareUrl);
    expect(draft).toMatch(/On \d{1,2} \w+ 20\d\d I asked Google's Gemini/);
    expect(draft).toMatch(/directional/);
    expect(draft).not.toMatch(BANNED_SUMMARY_WORDS);
  });
});
