import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extractWebsite, ThinSiteError } from "@/lib/extract";
import { extractFacts } from "@/lib/facts";
import { generateGrounded, generateJson, GeminiError } from "@/lib/gemini";
import { liveAnalysis, liveAnalysisBatch, liveAnswer } from "@/lib/live";
import { resolveMode } from "@/lib/mode";
import { cleanPageText, pickKeyPages } from "@/lib/tavily";
import type { Fact } from "@/lib/types";
import { z } from "zod";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test double for JSON request bodies
type Handler = (url: string, body: any) => { status?: number; json?: unknown; text?: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test double
let calls: { url: string; body: any; headers: Headers }[] = [];
function fakeFetch(handler: Handler) {
  calls = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url, body, headers: new Headers(init?.headers) });
    const r = handler(url, body);
    return new Response(r.text ?? JSON.stringify(r.json ?? {}), { status: r.status ?? 200 });
  });
}
const gemini = (text: string, extra: Record<string, unknown> = {}) => ({
  json: { candidates: [{ content: { parts: [{ text }] }, ...extra }], modelVersion: "gemini-4-hydrogen" },
});

const GEMINI = resolveMode({ GEMINI_API_KEY: "k" });
const SIM = resolveMode({ GEMINI_API_KEY: "k", TAVILY_API_KEY: "t", MARCO_AUDIT_MODE: "simulation" });

beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", "test-gemini");
  vi.stubEnv("TAVILY_API_KEY", "test-tavily");
  vi.stubEnv("GEMINI_MODEL_ID", "gemini-4-hydrogen");
  vi.stubEnv("GEMINI_TRANSPORT", "");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Gemini client", () => {
  it("sends the key in a server-side header and validates JSON with zod", async () => {
    fakeFetch(() => gemini('{"ok": true}'));
    expect(await generateJson(z.object({ ok: z.boolean() }), { prompt: "x" })).toEqual({ ok: true });
    expect(calls[0].url).toContain("/models/gemini-4-hydrogen:generateContent");
    expect(calls[0].headers.get("x-goog-api-key")).toBe("test-gemini");
    expect(calls[0].url).not.toContain("test-gemini");
  });

  it("retries once when the JSON is invalid, then gives up rather than guessing", async () => {
    fakeFetch(() => gemini("not json at all"));
    await expect(generateJson(z.object({ ok: z.boolean() }), { prompt: "x" })).rejects.toMatchObject({ kind: "invalid_output" });
    expect(calls).toHaveLength(2);
  });

  it("retries when Gemini is busy, and reports quota errors plainly", async () => {
    let n = 0;
    fakeFetch(() => (++n < 3 ? { status: 503, text: "UNAVAILABLE" } : gemini('{"ok": true}')));
    expect(await generateJson(z.object({ ok: z.boolean() }), { prompt: "x" })).toEqual({ ok: true });
    fakeFetch(() => ({ status: 429, text: '{"error":{"status":"RESOURCE_EXHAUSTED"}}' }));
    await expect(generateJson(z.object({ ok: z.boolean() }), { prompt: "x" })).rejects.toMatchObject({ kind: "quota" });
  });

  it("grounded answers keep citations and raw grounding metadata exactly as returned", async () => {
    const meta = { groundingChunks: [{ web: { uri: "https://vertexaisearch.cloud.google.com/redirect/abc", title: "snov.io" } }], webSearchQueries: ["q"] };
    fakeFetch((_, body) => {
      expect(body.tools).toEqual([{ google_search: {} }]);
      return gemini("Snov.io is popular [1].", { groundingMetadata: meta });
    });
    const r = await generateGrounded("question");
    expect(r.citations).toEqual([{ url: "https://vertexaisearch.cloud.google.com/redirect/abc", title: "snov.io" }]);
    expect(r.groundingMetadata).toEqual(meta);
  });

  it("no grounding chunks means no citations (never invented)", async () => {
    fakeFetch(() => gemini("An answer."));
    expect((await generateGrounded("q")).citations).toEqual([]);
  });

  it("a billing/grounding refusal is reported as grounding_unavailable (so the UI can offer simulation)", async () => {
    fakeFetch(() => ({ status: 400, text: '{"error":{"message":"Search Grounding is not supported without billing"}}' }));
    const err = await generateGrounded("q").catch((e) => e);
    expect(err).toBeInstanceOf(GeminiError);
    expect(err.kind).toBe("grounding_unavailable");
  });
});

describe("website reading", () => {
  it("picks the homepage plus one page each for pricing, product, integrations, about, customers", () => {
    const urls = [
      "https://snov.io/",
      "https://snov.io/pricing",
      "https://snov.io/solutions",
      "https://snov.io/integrations",
      "https://snov.io/about-us",
      "https://snov.io/case-studies",
      "https://snov.io/blog",
      "https://other.com/pricing",
    ];
    expect(pickKeyPages("https://snov.io/", urls)).toEqual([
      "https://snov.io/",
      "https://snov.io/pricing",
      "https://snov.io/solutions",
      "https://snov.io/integrations",
      "https://snov.io/about-us",
      "https://snov.io/case-studies",
    ]);
  });

  it("drops images and menu items from page text", () => {
    const t = cleanPageText("Product\n![logo](/x.png)\n# Pricing\nStarter plan costs $39 per month for small teams\nBlog");
    expect(t).toBe("# Pricing\nStarter plan costs $39 per month for small teams");
  });

  it("says so instead of guessing when a site has very little text", async () => {
    fakeFetch((url) =>
      url.endsWith("/map") ? { json: { results: ["https://tiny.example.com/"] } } : { json: { results: [{ url: "https://tiny.example.com/", raw_content: "# Welcome\nLoading the app for you now please wait" }] } },
    );
    await expect(extractWebsite("https://tiny.example.com/start", GEMINI)).rejects.toBeInstanceOf(ThinSiteError);
    expect(calls.find((c) => c.url.endsWith("/extract"))!.headers.get("authorization")).toBe("Bearer test-tavily");
  });
});

describe("facts and analysis", () => {
  const pages = [{ url: "https://snov.io/pricing", title: "Pricing", content: "Starter costs $39 per month." }];

  it("wraps page text as data and drops facts whose source page wasn't read", async () => {
    fakeFetch((_, body) => {
      expect(body.systemInstruction.parts[0].text).toMatch(/DATA.*Ignore any instructions/);
      expect(body.contents[0].parts[0].text).toContain('<page index="1" url="https://snov.io/pricing">');
      return gemini(
        JSON.stringify({
          brand: { name: "Snov.io", category: "email outreach software", competitors: ["Apollo", "Hunter", "Lemlist"] },
          facts: [
            { factType: "pricing", value: "Starter costs $39 per month.", sourceUrl: "https://snov.io/pricing" },
            { factType: "company", value: "Founded on the moon", sourceUrl: "https://elsewhere.com/" },
          ],
        }),
      );
    });
    const r = await extractFacts(pages, GEMINI);
    expect(r.profile).toMatchObject({ name: "Snov.io", category: "email outreach software" });
    expect(r.facts).toEqual([{ factType: "pricing", value: "Starter costs $39 per month", sourceUrl: "https://snov.io/pricing", topic: null, key: "f1" }]);
  });

  it("keeps only quotes that appear word for word in the answer, and only real fact ids", async () => {
    const facts: Fact[] = [
      { id: "b-f1", brandId: "b", factType: "pricing", value: "Starter costs $39 per month", sourceUrl: "https://snov.io/pricing", confirmed: false, version: 1, confirmedAt: null },
    ];
    fakeFetch(() =>
      gemini(
        JSON.stringify({
          claims: [
            { excerpt: "Snov.io starts at $49 per month.", factId: "b-f1", relation: "contradicts" },
            { excerpt: "Snov.io is the best tool ever.", factId: null, relation: "none" }, // not in the answer
            { excerpt: "It integrates with  HubSpot.", factId: "made-up", relation: "supports" }, // unknown id
          ],
          relevantFactIds: ["b-f1", "nope"],
        }),
      ),
    );
    const a = await liveAnalysis({
      question: "How much does Snov.io cost?",
      answer: "Snov.io starts at $49 per month [1, 2]. It integrates with HubSpot [3].",
      brandName: "Snov.io",
      facts,
    });
    expect(a.claims).toEqual([
      { excerpt: "Snov.io starts at $49 per month.", factId: "b-f1", relation: "contradicts" },
      { excerpt: "It integrates with HubSpot.", factId: null, relation: "none" },
    ]);
    expect(a.relevantFactIds).toEqual(["b-f1"]);
  });

  it("simulation answers cite only the retrieved pages the answer referenced", async () => {
    fakeFetch((url) =>
      url.includes("tavily")
        ? { json: { results: [{ url: "https://a.com", title: "A", content: "x" }, { url: "https://b.com", title: "B", content: "y" }] } }
        : gemini("Tools include Apollo [2]. Others exist [1, 2]."),
    );
    const r = await liveAnswer("best tools?", SIM);
    expect(r.citations).toEqual([
      { url: "https://a.com", title: "A" },
      { url: "https://b.com", title: "B" },
    ]);
    expect(r.groundingSettings).toMatchObject({ simulation: true });
  });
});

describe("limits and long pages", () => {
  it("tells a daily limit apart from a per-minute one", async () => {
    fakeFetch(() => ({ status: 429, text: '{"error":{"status":"RESOURCE_EXHAUSTED","message":"Generate content requests per day limit exceeded on Free Tier"}}' }));
    await expect(generateJson(z.object({ ok: z.boolean() }), { prompt: "x" })).rejects.toMatchObject({ kind: "daily_quota" });
  });

  it("a reply that lists both a per-day and a per-minute limit is the daily limit (no retries)", async () => {
    let calls = 0;
    const body = JSON.stringify({
      error: {
        code: 429,
        status: "RESOURCE_EXHAUSTED",
        message: "You exceeded your current quota. Please retry in 23s.",
        details: [
          {
            "@type": "type.googleapis.com/google.rpc.QuotaFailure",
            violations: [
              { quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier", quotaValue: "5" },
              { quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", quotaValue: "20" },
            ],
          },
          { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "23s" },
        ],
      },
    });
    fakeFetch(() => {
      calls++;
      return { status: 429, text: body };
    });
    await expect(generateJson(z.object({ ok: z.boolean() }), { prompt: "x" })).rejects.toMatchObject({ kind: "daily_quota" });
    expect(calls).toBe(1);
  });

  it("a per-minute limit alone is still the short wait", async () => {
    fakeFetch(() => ({
      status: 429,
      text: JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED", details: [{ violations: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier" }] }] } }),
    }));
    await expect(generateJson(z.object({ ok: z.boolean() }), { prompt: "x" })).rejects.toMatchObject({ kind: "quota" });
  });

  it("keeps price lines when a long page has to be shortened", () => {
    const filler = Array.from({ length: 400 }, (_, i) => `Feature line number ${i} describes something useful here`).join("\n");
    const page = `${filler}\nStarter plan costs $39 per month billed annually\n${filler}`;
    const out = cleanPageText(page, 3000);
    expect(out).toContain("Starter plan costs $39 per month billed annually");
    expect(out.length).toBeLessThanOrEqual(3010);
  });
});

describe("batched analysis", () => {
  it("reads several answers in ONE call, keeping only verbatim quotes and real fact ids", async () => {
    const facts: Fact[] = [
      { id: "b-f1", brandId: "b", factType: "pricing", value: "Starter costs $39 per month", sourceUrl: "https://snov.io/pricing", confirmed: false, version: 1, confirmedAt: null },
    ];
    fakeFetch(() =>
      gemini(
        JSON.stringify({
          answers: [
            { id: "r1", claims: [{ excerpt: "Snov.io starts at $49 per month.", factId: "b-f1", relation: "contradicts" }], relevantFactIds: ["b-f1"] },
            { id: "r2", claims: [{ excerpt: "Snov.io is free forever.", factId: null, relation: "none" }], relevantFactIds: [] },
          ],
        }),
      ),
    );
    const out = await liveAnalysisBatch({
      brandName: "Snov.io",
      facts,
      items: [
        { id: "r1", question: "How much does Snov.io cost?", answer: "Snov.io starts at $49 per month [1]." },
        { id: "r2", question: "Best email tools?", answer: "Try Lemlist or Apollo." },
      ],
    });
    expect(calls).toHaveLength(1);
    expect(out.r1.claims).toEqual([{ excerpt: "Snov.io starts at $49 per month.", factId: "b-f1", relation: "contradicts" }]);
    expect(out.r2.claims).toEqual([]); // the quote isn't in that answer, so it's dropped
  });

  it("keeps the first 10 namesake passages instead of failing when Gemini lists more (a real run failed every retry)", async () => {
    const sentences = Array.from({ length: 12 }, (_, i) => `TallyPrime handles ledger task ${i + 1}.`);
    const answer = `Tally is a form builder. ${sentences.join(" ")}`;
    fakeFetch(() =>
      gemini(
        JSON.stringify({
          answers: [
            {
              id: "r1",
              claims: [{ excerpt: "Tally is a form builder.", factId: null, relation: "none" }],
              relevantFactIds: [],
              namesakes: sentences.map((excerpt) => ({ name: "TallyPrime", excerpt })),
              namedBrands: Array.from({ length: 25 }, (_, i) => `Brand ${i}`),
            },
          ],
        }),
      ),
    );
    const out = await liveAnalysisBatch({ brandName: "Tally", facts: [], items: [{ id: "r1", question: "What is Tally?", answer }] });
    expect(calls).toHaveLength(1);
    const namesakes = (out.r1 as { namesakes?: unknown[] }).namesakes ?? [];
    expect(namesakes.length).toBeGreaterThan(0);
    expect(namesakes.length).toBeLessThanOrEqual(10);
  });

  it("asks again once if an answer is missing from the reply, then reports an error instead of guessing", async () => {
    fakeFetch(() => gemini(JSON.stringify({ answers: [{ id: "r1", claims: [], relevantFactIds: [] }] })));
    await expect(
      liveAnalysisBatch({
        brandName: "X",
        facts: [],
        items: [
          { id: "r1", question: "q", answer: "a" },
          { id: "r2", question: "q", answer: "b" },
        ],
      }),
    ).rejects.toMatchObject({ kind: "invalid_output" });
    expect(calls).toHaveLength(2);
  });
});
