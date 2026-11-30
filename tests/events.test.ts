import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as eventsRoute } from "@/app/api/events/route";
import { POST as signInRoute } from "@/app/api/auth/signin/route";
import { POST as snapshotRoute } from "@/app/api/snapshot/route";
import { POST as stepRoute } from "@/app/api/audits/[id]/step/route";
import { BROWSER_TOKEN_COOKIE } from "@/lib/access";
import { track } from "@/lib/events";
import { storeBackend } from "@/lib/store";

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "marco-events-"));
  vi.stubEnv("MARCO_DATA_DIR", dir);
  for (const k of ["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "GEMINI_API_KEY"]) vi.stubEnv(k, "");
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const post = (url: string, body: unknown, cookie = "") =>
  new Request(`http://localhost${url}`, { method: "POST", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify(body) });

describe("funnel events", () => {
  it("records each step on the server, with no personal data", async () => {
    await eventsRoute(post("/api/events", { name: "landing_viewed" }));
    const res = await snapshotRoute(post("/api/snapshot", { url: "https://private-company.example.com" }));
    const { auditId } = await res.json();
    const cookie = `${BROWSER_TOKEN_COOKIE}=${res.headers.get("set-cookie")!.match(/marco_browser=([^;]+)/)![1]}`;
    for (let i = 0; i < 20; i++) {
      const s = await (await stepRoute(post(`/api/audits/${auditId}/step`, {}, cookie), { params: Promise.resolve({ id: auditId }) })).json();
      if (s.status === "done") break;
    }
    await signInRoute(post("/api/auth/signin", { email: "founder@private-company.example.com" }, cookie));

    const events = await storeBackend().listEvents("2000-01-01T00:00:00.000Z");
    expect(events.map((e) => e.name)).toEqual(["landing_viewed", "snapshot_started", "snapshot_completed", "signup"]);
    expect(events[1].props).toEqual({ mode: "MOCK" });
    // Nothing personal in any event: no emails, addresses or company names.
    expect(JSON.stringify(events)).not.toMatch(/private-company|@|https?:/);
    // Anonymous steps carry no id at all.
    expect(events[0].userId).toBeNull();
    expect(events[1].userId).toBeNull();
  });

  it("only accepts known page-view events from the browser, and never breaks the page if recording fails", async () => {
    expect((await eventsRoute(post("/api/events", { name: "marked_published" }))).status).toBe(400);
    expect((await eventsRoute(post("/api/events", { name: "anything" }))).status).toBe(400);
    const spy = vi.spyOn(storeBackend(), "recordEvent").mockRejectedValueOnce(new Error("db down"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await expect(track("pricing_viewed", { props: { price: 49 } })).resolves.toBeUndefined();
    expect(warn.mock.calls[0][0]).toMatch(/event_not_recorded/);
    spy.mockRestore();
    warn.mockRestore();
  });
});
