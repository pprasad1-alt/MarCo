/**
 * Strategy features, Phase 4: brand-name clarity check, correction formats, effort, "Delete my data".
 * Mock mode only; no Gemini call anywhere.
 */
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as deleteRoute } from "@/app/api/brands/[id]/delete/route";
import { POST as stepRoute } from "@/app/api/audits/[id]/step/route";
import { POST as snapshotRoute } from "@/app/api/snapshot/route";
import { BROWSER_TOKEN_COOKIE } from "@/lib/access";
import { applyActionOp } from "@/lib/actions";
import { runSnapshotToEnd, startDeepAudit, startSnapshot } from "@/lib/audit";
import { clarityQuestions, clarityRecommendation, clarityRisk, otherNamesIn, readClarityAnswer } from "@/lib/clarity";
import { checkDraftClaims } from "@/lib/drafts";
import { isStructuralLine } from "@/lib/draft-formats";
import { templateFormatDraft } from "@/lib/draft-templates";
import { applyFactReview } from "@/lib/facts";
import { resolveMode } from "@/lib/mode";
import { effortFor } from "@/lib/priority";
import { getActionBundle, getSnapshotBundle, readStore, storeBackend, updateStore } from "@/lib/store";
import { canApproveDraft, type Fact } from "@/lib/types";

const MOCK = resolveMode({});
let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "marco-phase4-"));
  vi.stubEnv("MARCO_DATA_DIR", dir);
  vi.stubEnv("MARCO_ACCOUNTS", "off");
  for (const k of ["GEMINI_API_KEY", "TAVILY_API_KEY", "SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "MARCO_ADMIN_EMAILS"]) vi.stubEnv(k, "");
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

async function deepAudit() {
  const s = await startSnapshot("https://flowops.com", MOCK);
  if (!s.ok) throw new Error(s.error);
  await runSnapshotToEnd(s.auditId, MOCK);
  const b = (await getSnapshotBundle(s.auditId))!;
  await updateStore({ brandId: b.brand!.id }, (data) => {
    const decisions = b.facts.map((f) => ({ id: f.id, value: f.value, decision: "confirm" as const }));
    const applied = applyFactReview(data.facts.filter((f) => f.brandId === b.brand!.id), { decisions }, new Date().toISOString());
    if (!applied.ok) throw new Error(applied.error);
    data.facts = data.facts.filter((f) => f.brandId !== b.brand!.id).concat(applied.facts);
    data.brands.find((x) => x.id === b.brand!.id)!.factsReviewedAt = new Date().toISOString();
  });
  const started = await startDeepAudit(s.auditId, "pricing_plans", MOCK);
  if (!started.ok) throw new Error(started.error);
  const status = await runSnapshotToEnd(started.auditId, MOCK);
  return { status, bundle: (await getSnapshotBundle(started.auditId))! };
}

const BRAND = { name: "Tally", category: "online form builder", url: "https://tally.so" };

describe("brand-name clarity check", () => {
  it("asks the two questions", () => {
    expect(clarityQuestions(BRAND).map((q) => q.question)).toEqual(["What is Tally?", "What is Tally, the online form builder?"]);
  });

  it("reads answers by rule: other same-name products, ambiguity, not found, own website", () => {
    const plain = readClarityAnswer(
      { kind: "plain", question: "What is Tally?", answer: "Tally can refer to several things. TallyPrime is accounting software from Tally Solutions. A tally is also a count.", citations: [], modelId: null },
      BRAND,
    );
    expect(plain).toMatchObject({ describesCompany: false, ambiguous: true, otherNames: ["TallyPrime"] });
    const category = readClarityAnswer(
      { kind: "category", question: "What is Tally, the online form builder?", answer: "Tally is a free online form builder that works like a document.", citations: [{ url: "https://tally.so/help" }], modelId: null },
      BRAND,
    );
    expect(category.describesCompany).toBe(true);
    const unknown = readClarityAnswer(
      { kind: "category", question: "What is Tally, the online form builder?", answer: "I couldn't find an online form builder called Tally.", citations: [], modelId: null },
      BRAND,
    );
    expect(unknown).toMatchObject({ describesCompany: false, notFound: true });
    expect(clarityRisk([plain, category])).toBe("medium");
    expect(clarityRisk([plain, unknown])).toBe("high");
    expect(clarityRisk([{ ...category, kind: "plain" }, category])).toBe("low");
    expect(clarityRisk([plain])).toBeNull();
    expect(otherNamesIn("talliest tallyho TallyPrime Tally's", "Tally")).toEqual(["TallyPrime"]);
  });

  it("recommends clear naming on the homepage and About page plus Organization structured data", () => {
    const rec = clarityRecommendation({ checkedAt: "2026-12-04T00:00:00Z", mode: "MOCK", answers: [], risk: "medium" }, BRAND, false);
    expect(rec.outcome).toBe("investigate");
    expect(rec.steps.join(" ")).toMatch(/Homepage[^]*About page[^]*Organization structured data/);
    expect(rec.steps[0]).toContain("Tally is an online form builder");
    const low = clarityRecommendation({ checkedAt: "2026-12-04T00:00:00Z", mode: "MOCK", answers: [], risk: "low" }, BRAND, true);
    expect(low).toMatchObject({ outcome: "no_correction", heading: "No correction recommended" });
  });

  it("runs as the last step of a deep audit (mock): 2 questions, saved on the audit", async () => {
    const { status, bundle } = await deepAudit();
    expect(status.status).toBe("done");
    const clarity = bundle.audit.clarity!;
    expect(clarity.answers.map((a) => a.kind)).toEqual(["plain", "category"]);
    expect(clarity.answers[0].otherNames).toContain("FlowOpsHub");
    expect(clarity.risk).toBe("medium");
  });
});

describe("correction formats", () => {
  const facts = [
    { id: "f1", brandId: "b", value: "Free plan for up to 5 users", factType: "pricing", confirmed: true, rejected: false, sourceUrl: "https://flowops.com/pricing", version: 1 },
  ] as unknown as Fact[];

  it("FAQ answer: the question isn't a claim; the answer is checked", () => {
    const { text, links } = templateFormatDraft("faq", { brandName: "FlowOps", facts, kind: "inaccurate" });
    expect(text).toBe("## How much does FlowOps cost?\n\nFlowOps has a free plan for up to 5 users.");
    const checks = checkDraftClaims(text, facts, links, "faq");
    expect(checks.map((c) => c.claimText)).toEqual(["FlowOps has a free plan for up to 5 users."]);
    expect(checks.every((c) => c.supported)).toBe(true);
  });

  it("listing correction request: quotes the wrong text and the confirmed fact with its source", () => {
    const { text, links } = templateFormatDraft("listing_request", { brandName: "FlowOps", facts, kind: "inaccurate", wrongText: "FlowOps has no free plan." });
    expect(text).toContain("An AI assistant cited your page ([link to your page]) and said: “FlowOps has no free plan.”");
    expect(text).toContain("Source: https://flowops.com/pricing");
    const checks = checkDraftClaims(text, facts, links, "listing_request");
    expect(checks.map((c) => c.claimText)).toEqual(["FlowOps has a free plan for up to 5 users."]);
    expect(canApproveDraft({ claimChecks: checks })).toBe(true);
  });

  it("courtesy lines are skipped only in their own format, and a claim added anywhere still blocks approval", () => {
    expect(isStructuralLine("Thanks,", "listing_request")).toBe(true);
    expect(isStructuralLine("Thanks,", "page_section")).toBe(false);
    expect(isStructuralLine("Q: Is FlowOps the #1 platform?", "listing_request")).toBe(false);
    const text = `${templateFormatDraft("listing_request", { brandName: "FlowOps", facts, kind: "inaccurate", wrongText: "No free plan." }).text}\nFlowOps is the #1 platform for startups.`;
    expect(canApproveDraft({ claimChecks: checkDraftClaims(text, facts, [], "listing_request") })).toBe(false);
    const sneaky = "Q: Does FlowOps have a free plan?\n\nA: FlowOps is the #1 platform.";
    expect(canApproveDraft({ claimChecks: checkDraftClaims(sneaky, facts, [], "faq") })).toBe(false);
  });

  it("switching format on an action card makes a new claim-checked revision from the same confirmed facts", async () => {
    const { bundle } = await deepAudit();
    const action = bundle.actions.find((a) => a.outcome === "correction")!;
    expect(action).toBeDefined();
    for (const format of ["faq", "listing_request", "page_section"] as const) {
      const r = await applyActionOp(action.id, { op: "format", format });
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.draft.format).toBe(format);
      expect(r.action.status).toBe("In review");
      expect(canApproveDraft(r.draft)).toBe(true);
      expect(r.draft.claimChecks.every((c) => c.factId)).toBe(true);
    }
    const listing = await applyActionOp(action.id, { op: "format", format: "listing_request" });
    if (listing.ok) {
      // Approval is blocked once an unsupported sentence is added, in any format.
      await applyActionOp(action.id, { op: "save", text: `${listing.draft.text}\nWe are the #1 platform.`, links: [] });
      expect((await applyActionOp(action.id, { op: "approve" })).ok).toBe(false);
    }
    expect((await getActionBundle(action.id))!.latestDraft!.format).toBe("listing_request");
  });
});

describe("effort by rule", () => {
  it("edit an existing page = low, new page = medium, third-party request = high", () => {
    expect(effortFor({ outcome: "correction", destination: "Your pricing page", recommendedAction: "State it plainly on your pricing page." })).toBe("low");
    expect(effortFor({ outcome: "correction", destination: "A “FlowOps for agencies” page", recommendedAction: "Create a “FlowOps for agencies” page." })).toBe("medium");
    expect(
      effortFor({ outcome: "correction", destination: "Request a correction from the listing owner (g2.com), and make it explicit on your pricing page", recommendedAction: "Ask g2.com to correct their listing." }),
    ).toBe("high");
    expect(effortFor({ outcome: "investigate", destination: "Third-party listings and review sites", recommendedAction: "Find where the wrong information comes from." })).toBe("high");
    expect(effortFor({ outcome: "no_correction", destination: "None", recommendedAction: "No correction recommended." })).toBeNull();
  });
});

describe("Delete my data", () => {
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;
  const post = (url: string, cookie: string, body?: unknown) =>
    new Request(`http://localhost${url}`, { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

  it("deletes the company's data for its own browser only; demo backups only for the admin", async () => {
    const res = await snapshotRoute(post("/api/snapshot", "", { url: "https://flowops.example.com" }));
    const auditId = (await res.json()).auditId;
    const cookie = `${BROWSER_TOKEN_COOKIE}=${res.headers.get("set-cookie")!.match(new RegExp(`${BROWSER_TOKEN_COOKIE}=([^;]+)`))![1]}`;
    for (let i = 0; i < 40; i++) if ((await (await stepRoute(post(`/api/audits/${auditId}/step`, cookie), ctx(auditId))).json()).status === "done") break;
    const brandId = (await getSnapshotBundle(auditId))!.brand!.id;
    await updateStore({ brandId }, (d) => {
      d.brands.find((b) => b.id === brandId)!.brandVoice = { rules: "Friendly.", context: "", fileName: null, updatedAt: new Date().toISOString() };
    });
    await storeBackend().createShareLink({ id: "share-hash-1", auditId, brandId, ownerId: "someone", createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 86400000).toISOString(), revokedAt: null });

    expect((await deleteRoute(post(`/api/brands/${brandId}/delete`, cookie, {}), ctx(brandId))).status).toBe(400); // needs confirm
    expect((await deleteRoute(post(`/api/brands/${brandId}/delete`, `${BROWSER_TOKEN_COOKIE}=another-browser`, { confirm: true }), ctx(brandId))).status).toBe(403);
    const ok = await deleteRoute(post(`/api/brands/${brandId}/delete`, cookie, { confirm: true }), ctx(brandId));
    expect(ok.status).toBe(200);

    const data = await readStore({ brandId: "" });
    expect(data.brands.some((b) => b.id === brandId)).toBe(false);
    expect(data.audits.some((a) => a.brandId === brandId)).toBe(false);
    expect(data.facts.some((f) => f.brandId === brandId)).toBe(false);
    expect(await storeBackend().getShareLink("share-hash-1")).toBeNull();
    expect(await getSnapshotBundle(auditId)).toBeNull();

    // A saved demo backup (public) can't be deleted by its browser, only by the admin.
    const res2 = await snapshotRoute(post("/api/snapshot", "", { url: "https://flowops.example.com" }));
    const audit2 = (await res2.json()).auditId;
    const cookie2 = `${BROWSER_TOKEN_COOKIE}=${res2.headers.get("set-cookie")!.match(new RegExp(`${BROWSER_TOKEN_COOKIE}=([^;]+)`))![1]}`;
    const brand2 = (await getSnapshotBundle(audit2))!.brand!.id;
    await updateStore({ brandId: brand2 }, (d) => {
      d.brands.find((b) => b.id === brand2)!.visibility = "public";
    });
    expect((await deleteRoute(post(`/api/brands/${brand2}/delete`, cookie2, { confirm: true }), ctx(brand2))).status).toBe(403);
    expect((await readStore({ brandId: brand2 })).brands.some((b) => b.id === brand2)).toBe(true);
  });
});
