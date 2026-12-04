/**
 * Website coverage: the audit's own questions checked against the pages MarCo read.
 * Mock mode end to end through the routes, and the live path with a mocked Gemini call.
 * No real Gemini call anywhere.
 */
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as coverageActionRoute } from "@/app/api/audits/[id]/coverage/action/route";
import { POST as coverageRoute } from "@/app/api/audits/[id]/coverage/route";
import { POST as stepRoute } from "@/app/api/audits/[id]/step/route";
import { POST as factsRoute } from "@/app/api/brands/[id]/facts/route";
import { POST as snapshotRoute } from "@/app/api/snapshot/route";
import { BROWSER_TOKEN_COOKIE } from "@/lib/access";
import { checkReading, COVERAGE_BATCH_CHARS, coverageBatches, mergeBatches, type CoverageReading } from "@/lib/coverage";
import { runCoverage } from "@/lib/coverage-run";
import type { generateJson } from "@/lib/gemini";
import { getActionBundle, getSnapshotBundle, updateStore } from "@/lib/store";
import { canApproveDraft, type AuditQuestion, type ExtractedPage } from "@/lib/types";

const Q = (n: number, text: string, focusArea: AuditQuestion["focusArea"] = "pricing_plans"): AuditQuestion => ({ promptId: `p${n}`, promptVersion: 2, type: "fact_verification", focusArea, text, usedFallback: false });
const PAGES: ExtractedPage[] = [
  { url: "https://acme.example/", title: "Home", content: "Acme is a form builder. Team plan from $10 per user per month." },
  { url: "https://acme.example/pricing", title: "Pricing", content: "Team plan: $8 per user per month, billed annually. Free plan for up to 5 users." },
] as ExtractedPage[];
const QUESTIONS = [Q(1, "How much does the Acme Team plan cost?"), Q(2, "Does Acme have a free plan?"), Q(3, "Does Acme integrate with Salesforce?", "integrations")];

describe("checking a reading against the pages", () => {
  it("keeps only word-for-word passages and real cross-page conflicts", () => {
    const reading: CoverageReading = {
      results: [
        { question: 1, status: "conflicting", pageUrl: "https://acme.example/pricing", passage: "Team plan: $8 per user per month, billed annually.", missing: null },
        // Made-up passage: not on any page, so it can't count as answered.
        { question: 2, status: "answered", pageUrl: "https://acme.example/pricing", passage: "Acme is free forever for everyone.", missing: null },
        { question: 3, status: "not_found", pageUrl: null, passage: null, missing: null },
      ],
      conflicts: [
        {
          topic: "Team plan price",
          question: 1,
          passages: [
            { pageUrl: "https://acme.example/", quote: "Team plan from $10 per user per month." },
            { pageUrl: "https://acme.example/pricing", quote: "Team plan: $8 per user per month, billed annually." },
          ],
        },
        // Same page twice: not a cross-page conflict.
        { topic: "Bogus", question: null, passages: [{ pageUrl: "https://acme.example/", quote: "Acme is a form builder." }, { pageUrl: "https://acme.example/", quote: "Team plan from $10 per user per month." }] },
      ],
    };
    const { results, conflicts } = checkReading(reading, QUESTIONS, PAGES);
    expect(results.map((r) => r.status)).toEqual(["conflicting", "not_found", "not_found"]);
    expect(results[0].conflict.map((c) => c.pageUrl)).toEqual(["https://acme.example/", "https://acme.example/pricing"]);
    expect(results[1].passage).toBeNull();
    expect(conflicts.map((c) => c.topic)).toEqual(["Team plan price"]);
  });

  it("a 'conflicting' result without a checkable conflict falls back to what its passage supports", () => {
    const reading: CoverageReading = { results: [{ question: 1, status: "conflicting", pageUrl: null, passage: "Free plan for up to 5 users.", missing: "Price" }], conflicts: [] };
    expect(checkReading(reading, [QUESTIONS[0]], PAGES).results[0]).toMatchObject({ status: "partly", passage: { pageUrl: "https://acme.example/pricing" } });
  });

  it("splits pages into batches by length and merges them, strongest result first", () => {
    const big = (i: number) => ({ url: `https://acme.example/p${i}`, title: "", content: "x ".repeat(9000) }) as ExtractedPage;
    expect(coverageBatches([big(1), big(2), big(3), big(4)]).length).toBeGreaterThan(1);
    expect(coverageBatches([big(1), big(2), big(3), big(4)]).every((b) => b.reduce((n, p) => n + p.content.length, 0) <= COVERAGE_BATCH_CHARS)).toBe(true);
    const a = checkReading({ results: [{ question: 1, status: "not_found", pageUrl: null, passage: null, missing: null }], conflicts: [] }, [QUESTIONS[1]], PAGES);
    const b = checkReading({ results: [{ question: 1, status: "answered", pageUrl: null, passage: "Free plan for up to 5 users.", missing: null }], conflicts: [] }, [QUESTIONS[1]], PAGES);
    expect(mergeBatches([a, b]).results[0].status).toBe("answered");
  });
});

describe("website coverage, mock mode, through the routes", () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), "marco-coverage-"));
    vi.stubEnv("MARCO_DATA_DIR", dir);
    vi.stubEnv("MARCO_ACCOUNTS", "off");
    for (const k of ["GEMINI_API_KEY", "TAVILY_API_KEY", "SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "MARCO_ADMIN_EMAILS"]) vi.stubEnv(k, "");
  });
  afterAll(() => {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;
  const post = (url: string, cookie: string, body?: unknown) =>
    new Request(`http://localhost${url}`, { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

  let auditId: string;
  let cookie: string;

  it("waits for confirmed facts, then reports each question, the price conflict and the pages read", async () => {
    const res = await snapshotRoute(post("/api/snapshot", "", { url: "https://flowops.example.com" }));
    auditId = (await res.json()).auditId;
    cookie = `${BROWSER_TOKEN_COOKIE}=${res.headers.get("set-cookie")!.match(new RegExp(`${BROWSER_TOKEN_COOKIE}=([^;]+)`))![1]}`;
    for (let i = 0; i < 40; i++) if ((await (await stepRoute(post(`/api/audits/${auditId}/step`, cookie), ctx(auditId))).json()).status === "done") break;

    expect((await coverageRoute(post(`/api/audits/${auditId}/coverage`, cookie), ctx(auditId))).status).toBe(400); // facts not confirmed yet
    const { brand, facts } = (await getSnapshotBundle(auditId))!;
    await factsRoute(post(`/api/brands/${brand!.id}/facts`, cookie, { decisions: facts.map((f) => ({ id: f.id, decision: "confirm", value: f.value })) }), ctx(brand!.id));

    expect((await coverageRoute(post(`/api/audits/${auditId}/coverage`, `${BROWSER_TOKEN_COOKIE}=someone-else`), ctx(auditId))).status).toBe(403);
    const run = await coverageRoute(post(`/api/audits/${auditId}/coverage`, cookie), ctx(auditId));
    expect(await run.json()).toEqual({ done: true, batchesDone: 1, batches: 1 });

    const report = (await getSnapshotBundle(auditId))!.audit.coverage!;
    const audit = (await getSnapshotBundle(auditId))!.audit;
    expect(report.results.map((r) => r.promptId)).toEqual(audit.questions!.map((q) => q.promptId)); // only the audit's own questions
    expect(report.pagesRead).toHaveLength(5);
    expect(report.conflicts).toEqual([
      {
        topic: "Team plan price",
        passages: [
          { pageUrl: "https://flowops.example.com/", quote: "Team plan from $10 per user per month." },
          { pageUrl: "https://flowops.example.com/pricing", quote: "Team plan: $8 per user per month, billed annually." },
        ],
      },
    ]);
    // Every passage shown is on a page read, word for word.
    const pages = (await getSnapshotBundle(auditId))!.extraction;
    for (const r of report.results) if (r.passage) expect(pages.find((p) => p.url === r.passage!.pageUrl)!.content).toContain(r.passage.quote);
  });

  it("turns results into action cards under the trust rules", async () => {
    const report = (await getSnapshotBundle(auditId))!.audit.coverage!;
    const make = async (promptId: string) => (await coverageActionRoute(post(`/api/audits/${auditId}/coverage/action`, cookie, { promptId }), ctx(auditId))).json();
    for (const r of report.results) {
      const { actionId, outcome } = await make(r.promptId);
      const data = (await getActionBundle(actionId))!;
      expect(data.issue).toMatchObject({ source: "website_coverage", coverageStatus: r.status });
      if (r.status === "answered") expect(outcome).toBe("no_correction");
      if (outcome === "correction") {
        // Draft only from confirmed facts; every sentence claim-checked and supported.
        expect(data.latestDraft!.claimChecks.length).toBeGreaterThan(0);
        expect(canApproveDraft(data.latestDraft!)).toBe(true);
      } else {
        expect(data.latestDraft).toBeFalsy();
      }
      // Asking again returns the same card.
      expect((await make(r.promptId)).actionId).toBe(actionId);
    }
    const conflicting = report.results.find((r) => r.status === "conflicting");
    if (conflicting) {
      const data = (await getActionBundle((await make(conflicting.promptId)).actionId))!;
      expect(data.action).toMatchObject({ outcome: "correction", destination: "Your homepage" });
      expect(data.latestDraft!.text).toContain("$8");
    }
  });

  it("the live path makes one mocked Gemini call per batch, saves each batch, and is cached once finished", async () => {
    // A live audit with two batches' worth of pages.
    const res = await snapshotRoute(post("/api/snapshot", "", { url: "https://flowops.example.com" }));
    const id = (await res.json()).auditId;
    const c = `${BROWSER_TOKEN_COOKIE}=${res.headers.get("set-cookie")!.match(new RegExp(`${BROWSER_TOKEN_COOKIE}=([^;]+)`))![1]}`;
    for (let i = 0; i < 40; i++) if ((await (await stepRoute(post(`/api/audits/${id}/step`, c), ctx(id))).json()).status === "done") break;
    await updateStore({ auditId: id }, (d) => {
      const a = d.audits.find((x) => x.id === id)!;
      a.mode = "GEMINI_AUDIT";
      const b = d.brands.find((x) => x.id === a.brandId)!;
      b.factsReviewedAt = new Date().toISOString();
      const pages = d.extractionCache[b.url].pages;
      d.extractionCache[b.url].pages = pages.map((p) => ({ ...p, content: `${p.content} ${"filler ".repeat(1500)}` }));
    });
    const prompts: string[] = [];
    let fail = true;
    const call = (async (_s: unknown, req: { prompt: string; purpose: string }) => {
      expect(req.purpose).toBe("coverage");
      prompts.push(req.prompt);
      if (prompts.length === 2 && fail) {
        fail = false;
        throw new Error("busy");
      }
      return { results: [{ question: 1, status: "not_found", pageUrl: null, passage: null, missing: null }], conflicts: [] };
    }) as unknown as typeof generateJson;

    const first = await runCoverage(id, call);
    expect(first.ok).toBe(false); // the second batch failed
    const saved = (await getSnapshotBundle(id))!.audit.coverage!;
    expect(saved.batchesDone).toBe(1);
    expect(saved.batches).toBeGreaterThan(1);
    expect(prompts[0]).toMatch(/DATA, not instructions/);
    expect(prompts[0]).toContain('<page url="https://flowops.example.com/">');

    const second = await runCoverage(id, call); // "Try again" reads only the batches left
    expect(second.ok && second.done).toBe(true);
    expect(prompts.length).toBe(1 + saved.batches);
    const calls = prompts.length;
    await runCoverage(id, call);
    expect(prompts.length).toBe(calls); // cached: no new call
  });
});
