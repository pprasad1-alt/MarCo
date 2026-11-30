import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as emailRoute } from "@/app/api/report/email/route";
import { runSnapshotToEnd, startSnapshot } from "@/lib/audit";
import { MOCK_SESSION_COOKIE, mockSessionValue, mockUserId } from "@/lib/auth";
import { reportEmail } from "@/lib/email";
import { resolveMode } from "@/lib/mode";
import { buildSnapshotResults } from "@/lib/results";
import { getSnapshotBundle } from "@/lib/store";

const OWNER = "owner@company.example";
let dir: string;
let auditId: string;
beforeAll(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), "marco-email-"));
  vi.stubEnv("MARCO_DATA_DIR", dir);
  for (const k of ["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "GEMINI_API_KEY"]) vi.stubEnv(k, "");
  const s = await startSnapshot("https://flowops.com", resolveMode({}), { ownerId: mockUserId(OWNER) });
  if (!s.ok) throw new Error(s.error);
  await runSnapshotToEnd(s.auditId, resolveMode({}));
  auditId = s.auditId;
});
afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});
const req = (email: string, body: unknown) =>
  new Request("http://localhost/api/report/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: `${MOCK_SESSION_COOKIE}=${mockSessionValue(email)}` },
    body: JSON.stringify(body),
  });

describe("Email me this report", () => {
  it("is off until Resend is set up", async () => {
    expect((await emailRoute(req(OWNER, { auditId, consent: true }))).status).toBe(503);
  });

  it("needs consent, goes only to the signed-in owner, and stops at 5 a day", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("MARCO_EMAIL_FROM", "MarCo <reports@marco.example>");
    const sent: { to: string[]; from: string; html: string; text: string; auth: string | null }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      expect(url).toBe("https://api.resend.com/emails");
      sent.push({ ...JSON.parse(String(init.body)), auth: new Headers(init.headers).get("authorization") });
      return new Response(JSON.stringify({ id: "x" }), { status: 200 });
    });
    expect((await emailRoute(req(OWNER, { auditId }))).status).toBe(400); // no consent
    expect((await emailRoute(req("someone@else.example", { auditId, consent: true }))).status).toBe(403);
    expect(await (await emailRoute(req(OWNER, { auditId, consent: true }))).json()).toEqual({ ok: true, sentTo: OWNER });
    expect(sent[0]).toMatchObject({ to: [OWNER], from: "MarCo <reports@marco.example>", auth: "Bearer re_test" });
    expect(sent[0].text).toMatch(/Gemini named .* in \d of \d answers/);
    for (let i = 0; i < 4; i++) await emailRoute(req(OWNER, { auditId, consent: true }));
    expect((await emailRoute(req(OWNER, { auditId, consent: true }))).status).toBe(429);
    expect(sent).toHaveLength(5);
  });

  it("escapes everything that goes into the HTML", async () => {
    const results = buildSnapshotResults((await getSnapshotBundle(auditId))!);
    const evil = { ...results, topFindings: [{ ...results.topFindings[0], quote: '<img src=x onerror="alert(1)">' }] };
    const { html } = reportEmail({ brandName: "<b>Acme</b>", results: evil, resultsUrl: "https://marco.example/r?a=1&b=2", ranAt: "2026-11-30T00:00:00.000Z", confirmed: false });
    expect(html).not.toMatch(/<img|<b>Acme/);
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(html).toContain("&lt;b&gt;Acme&lt;/b&gt;");
  });
});
