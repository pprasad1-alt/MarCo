/**
 * Demo safety: a finished snapshot and a deep audit (with its action card and draft) can be
 * saved as demo backups and replayed. Mock data only, accounts off, through the real routes.
 */
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as backupRoute } from "@/app/api/audits/[id]/backup/route";
import { POST as stepRoute } from "@/app/api/audits/[id]/step/route";
import { POST as deepRoute } from "@/app/api/audits/route";
import { POST as factsRoute } from "@/app/api/brands/[id]/facts/route";
import { POST as snapshotRoute } from "@/app/api/snapshot/route";
import { BROWSER_TOKEN_COOKIE, readAccess, viewerFrom, writeAccess } from "@/lib/access";
import { ADMIN_COOKIE, adminCookieValue } from "@/lib/admin-key";
import { getActionBundle, getSnapshotBundle, listBackups } from "@/lib/store";
import { PRIVATE_PATHS } from "@/lib/site";

beforeAll(() => {
  vi.stubEnv("MARCO_DATA_DIR", mkdtempSync(path.join(os.tmpdir(), "marco-demo-")));
  vi.stubEnv("MARCO_ACCOUNTS", "off");
  vi.stubEnv("MARCO_ADMIN_KEY", "demo admin key for tests only");
  for (const k of ["GEMINI_API_KEY", "TAVILY_API_KEY", "SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "MARCO_ADMIN_EMAILS"]) vi.stubEnv(k, "");
});
afterAll(() => {
  rmSync(process.env.MARCO_DATA_DIR!, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;
const req = (url: string, cookie: string, body?: unknown) =>
  new Request(`http://localhost${url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

async function runToEnd(auditId: string, cookie: string) {
  for (let i = 0; i < 60; i++) {
    const s = await (await stepRoute(req(`/api/audits/${auditId}/step`, cookie), ctx(auditId))).json();
    if (s.status === "done") return;
    if (s.status === "failed" || s.error) throw new Error(JSON.stringify(s));
  }
  throw new Error("didn't finish");
}

describe("demo backups", () => {
  it("save a snapshot and a deep audit with its correction and draft, then replay them read-only", async () => {
    const res = await snapshotRoute(req("/api/snapshot", "", { url: "https://flowops.example.com" }));
    const snapshotId = (await res.json()).auditId;
    const token = res.headers.get("set-cookie")!.match(new RegExp(`${BROWSER_TOKEN_COOKIE}=([^;]+)`))![1];
    const browser = `${BROWSER_TOKEN_COOKIE}=${token}`;
    await runToEnd(snapshotId, browser);
    const { brand, facts } = (await getSnapshotBundle(snapshotId))!;
    const review = { decisions: facts.map((f) => ({ id: f.id, decision: "confirm", value: f.value })) };
    expect((await factsRoute(req(`/api/brands/${brand!.id}/facts`, browser, review), ctx(brand!.id))).status).toBe(200);
    const deepId = (await (await deepRoute(req("/api/audits", browser, { snapshotId, focusArea: "pricing_plans" }))).json()).auditId;
    await runToEnd(deepId, browser);

    // The draft has not been opened yet: saving the backup writes it first (mock: the template).
    const admin = `${browser}; ${ADMIN_COOKIE}=${adminCookieValue()}`;
    expect((await backupRoute(req(`/api/audits/${snapshotId}/backup`, admin), ctx(snapshotId))).status).toBe(200);
    expect((await backupRoute(req(`/api/audits/${deepId}/backup`, admin), ctx(deepId))).status).toBe(200);

    const backups = await listBackups();
    const snap = backups.find((b) => b.auditId === snapshotId)!;
    const deep = backups.find((b) => b.auditId === deepId)!;
    expect(snap).toMatchObject({ type: "snapshot", brandName: "FlowOps", correctionIds: [] });
    expect(deep).toMatchObject({ type: "deep", focusArea: "pricing_plans" });
    expect(deep.correctionIds.length).toBeGreaterThan(0);

    for (const actionId of deep.correctionIds) {
      const data = (await getActionBundle(actionId))!;
      expect(data.bundle.audit.savedAsBackupAt).toBeTruthy(); // drives "Saved result from [date]"
      expect(data.latestDraft?.writtenBy).toBe("template");
      expect(data.latestDraft?.claimChecks.length).toBeGreaterThan(0);
    }

    // Replays are public and read-only: anyone can view, nobody but an admin can change.
    const saved = (await getSnapshotBundle(deepId))!.brand!;
    expect(saved.visibility).toBe("public");
    expect(readAccess(saved, viewerFrom(null, undefined))).toBe("ok");
    expect(writeAccess(saved, viewerFrom(null, token))).toBe("forbidden");
  });

  it("the demo switchboard stays out of search engines", () => {
    expect(PRIVATE_PATHS).toContain("/demo");
  });
});
