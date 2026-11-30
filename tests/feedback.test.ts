import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as feedbackRoute } from "@/app/api/feedback/route";
import { runSnapshotToEnd, startDeepAudit, startSnapshot } from "@/lib/audit";
import { MOCK_SESSION_COOKIE, mockSessionValue, mockUserId } from "@/lib/auth";
import { applyFactReview } from "@/lib/facts";
import { resolveMode } from "@/lib/mode";
import { getSnapshotBundle, storeBackend, updateStore } from "@/lib/store";

const MOCK = resolveMode({});
const A = "owner@example.com";
let dir: string;
let snapshotId: string;
let deepId: string;

const req = (email: string | null, body: unknown) =>
  new Request("http://localhost/api/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: email ? `${MOCK_SESSION_COOKIE}=${mockSessionValue(email)}` : "" },
    body: JSON.stringify(body),
  });

beforeAll(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), "marco-feedback-"));
  vi.stubEnv("MARCO_DATA_DIR", dir);
  for (const k of ["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "GEMINI_API_KEY"]) vi.stubEnv(k, "");
  const s = await startSnapshot("https://flowops.com", MOCK, { ownerId: mockUserId(A) });
  if (!s.ok) throw new Error(s.error);
  await runSnapshotToEnd(s.auditId, MOCK);
  await updateStore({ brandId: s.brandId }, (data) => {
    const facts = data.facts.filter((f) => f.brandId === s.brandId);
    const r = applyFactReview(facts, { decisions: facts.map((f) => ({ id: f.id, decision: "confirm" as const, value: f.value })) }, new Date().toISOString());
    if (!r.ok) throw new Error(r.error);
    data.facts = data.facts.filter((f) => f.brandId !== s.brandId).concat(r.facts);
    data.brands.find((b) => b.id === s.brandId)!.factsReviewedAt = new Date().toISOString();
  });
  const d = await startDeepAudit(s.auditId, "pricing_plans", MOCK);
  if (!d.ok) throw new Error(d.error);
  await runSnapshotToEnd(d.auditId, MOCK);
  snapshotId = s.auditId;
  deepId = d.auditId;
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

describe("Is this finding right? Yes / No", () => {
  it("saves feedback with the label, model, question version and analysis prompt version", async () => {
    const claim = (await getSnapshotBundle(snapshotId))!.claims[0];
    const res = await feedbackRoute(req(A, { auditId: snapshotId, findingId: claim.id, verdict: "no", reason: "wrong_label", note: "It's right." }));
    expect(res.status).toBe(200);
    const [fb] = await storeBackend().listFeedback(snapshotId, mockUserId(A));
    expect(fb).toMatchObject({
      findingId: claim.id,
      findingType: "finding",
      verdict: "no",
      reason: "wrong_label",
      note: "It's right.",
      modelId: "mock-fixture",
      promptVersion: 2,
      analysisPromptVersion: "mock",
    });
    expect(fb.label).toMatch(/accurate|inaccurate|unverifiable/);
    expect(fb.promptId).toMatch(/^v2-/);
    // Answering again replaces the earlier answer.
    await feedbackRoute(req(A, { auditId: snapshotId, findingId: claim.id, verdict: "yes" }));
    const after = await storeBackend().listFeedback(snapshotId, mockUserId(A));
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ verdict: "yes", reason: null, note: null });
  });

  it('"No" on a deep-audit issue sets it aside with the reason; "Yes" brings it back', async () => {
    const issue = (await getSnapshotBundle(deepId))!.issues.find((i) => i.kind !== "accurate")!;
    await feedbackRoute(req(A, { auditId: deepId, findingId: issue.id, verdict: "no", reason: "not_relevant", note: "Old listing" }));
    let now = (await getSnapshotBundle(deepId))!.issues.find((i) => i.id === issue.id)!;
    expect(now).toMatchObject({ rejectedByUser: true, rejectionReason: "Not relevant: Old listing" });
    await feedbackRoute(req(A, { auditId: deepId, findingId: issue.id, verdict: "yes" }));
    now = (await getSnapshotBundle(deepId))!.issues.find((i) => i.id === issue.id)!;
    expect(now.rejectedByUser).toBe(false);
    const fb = (await storeBackend().listFeedback(deepId, mockUserId(A))).find((f) => f.findingId === issue.id)!;
    expect(fb).toMatchObject({ findingType: "issue", label: issue.kind, verdict: "yes" });
  });

  it("only the signed-in owner can give feedback; unknown findings are rejected", async () => {
    const claim = (await getSnapshotBundle(snapshotId))!.claims[0];
    expect((await feedbackRoute(req("someone-else@example.com", { auditId: snapshotId, findingId: claim.id, verdict: "no" }))).status).toBe(403);
    expect((await feedbackRoute(req(null, { auditId: snapshotId, findingId: claim.id, verdict: "no" }))).status).toBe(401);
    expect((await feedbackRoute(req(A, { auditId: snapshotId, findingId: "made-up", verdict: "no" }))).status).toBe(404);
    // A finding from another audit can't be attached to this one.
    const deepIssue = (await getSnapshotBundle(deepId))!.issues[0];
    expect((await feedbackRoute(req(A, { auditId: snapshotId, findingId: deepIssue.id, verdict: "no" }))).status).toBe(404);
  });
});
