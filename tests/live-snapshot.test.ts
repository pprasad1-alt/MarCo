import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { analysisBatchEnd, ANALYSIS_BATCH_CHARS, runSnapshotToEnd, startSnapshot } from "@/lib/audit";
import { resolveMode } from "@/lib/mode";
import { summarizeCosts } from "@/lib/costs";
import { getSnapshotBundle } from "@/lib/store";

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "marco-live-"));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => {
  vi.stubEnv("MARCO_DATA_DIR", dir);
  vi.stubEnv("GEMINI_API_KEY", "test-gemini");
  vi.stubEnv("TAVILY_API_KEY", "test-tavily");
  vi.stubEnv("GEMINI_MODEL_ID", "audited-model");
  vi.stubEnv("GEMINI_HELPER_MODEL", "helper-model");
  vi.stubEnv("GEMINI_TRANSPORT", "");
});

const page = (topic: string) =>
  `# Tallyleaf ${topic}\n` +
  Array.from({ length: 30 }, (_, i) => `Tallyleaf helps mid-sized European companies measure emissions, line ${i} about ${topic}.`).join("\n");

describe("live snapshot (fake Gemini and Tavily)", () => {
  it("uses about 7 Gemini calls: 1 facts + 5 answers + 1 batched analysis; only the 5 answers use the audited model", async () => {
    const gemini: { model: string; grounded: boolean }[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const ok = (json: unknown) => new Response(JSON.stringify(json), { status: 200 });
      if (url.endsWith("/map")) return ok({ results: ["https://tallyleaf.example/pricing"] });
      if (url.endsWith("/extract")) {
        return ok({ results: body.urls.map((u: string) => ({ url: u, raw_content: page(new URL(u).pathname), title: "Tallyleaf" })) });
      }
      const model = url.match(/models\/([^:]+):/)![1];
      gemini.push({ model, grounded: Boolean(body.tools) });
      const prompt: string = body.contents[0].parts[0].text;
      const reply = (text: string, extra = {}) => ok({ candidates: [{ content: { parts: [{ text }] }, ...extra }], modelVersion: model });
      if (body.tools) {
        return ok({
          candidates: [{ content: { parts: [{ text: "Carbonfolio and Emitrack are popular. Tallyleaf is another option." }] }, groundingMetadata: { groundingChunks: [], webSearchQueries: ["q1", "q2"] } }],
          modelVersion: model,
          usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 80 },
        });
      }
      if (prompt.includes("Extract the company's key facts")) {
        return reply(
          JSON.stringify({
            brand: {
              name: "Tallyleaf",
              category: "carbon accounting software",
              buyer: "mid-sized European companies",
              useCases: ["measuring Scope 3 emissions"],
              competitors: ["Carbonfolio"],
            },
            facts: [{ factType: "pricing", value: "Starter costs €290 per month", sourceUrl: "https://tallyleaf.example/", topic: "Starter" }],
          }),
        );
      }
      const ids = [...prompt.matchAll(/<answer id="([^"]+)">/g)].map((m) => m[1]);
      return reply(JSON.stringify({ answers: ids.map((id) => ({ id, claims: [{ excerpt: "Tallyleaf is another option.", factId: null, relation: "none" }], relevantFactIds: [] })) }));
    });

    const mode = resolveMode({ GEMINI_API_KEY: "k" });
    const s = await startSnapshot("https://tallyleaf.example", mode);
    if (!s.ok) throw new Error(s.error);
    const status = await runSnapshotToEnd(s.auditId, mode);
    expect(status.status).toBe("done");
    vi.unstubAllGlobals();

    expect(gemini).toHaveLength(7);
    expect(gemini.filter((c) => c.model === "audited-model")).toEqual(Array(5).fill({ model: "audited-model", grounded: true }));
    expect(gemini.filter((c) => c.model === "helper-model")).toHaveLength(2);

    const bundle = (await getSnapshotBundle(s.auditId))!;
    expect(bundle.runs.map((r) => r.promptText)).toEqual([
      "What are the best carbon accounting software tools for mid-sized European companies?",
      "What should I use for measuring Scope 3 emissions?",
      "What are the best alternatives to Carbonfolio?",
      "How much does Tallyleaf cost, and is there a free plan?",
      "What are the main features of Tallyleaf?",
    ]);
    expect(bundle.claims).toHaveLength(5);

    // Cost logging: every call is recorded with the audit, answer calls with their run.
    const usage = bundle.audit.usage!;
    expect(usage.filter((u) => u.provider === "gemini")).toHaveLength(7);
    expect(usage.filter((u) => u.purpose === "answer").map((u) => u.runId)).toEqual(bundle.runs.map((r) => r.id));
    expect(usage.filter((u) => u.provider === "tavily").map((u) => u.purpose)).toEqual(["site_map", "page_read"]);
    expect(bundle.runs[0].usageMetadata).toEqual({ promptTokenCount: 120, candidatesTokenCount: 80 });
    const summary = summarizeCosts(usage);
    expect(summary.geminiCalls).toBe(7);
    // These fake models have no known rate, so they're counted as unknown, never guessed.
    expect(summary.unknownRateCalls).toBe(7);
  });

  it("long answers are read in smaller batches; a timeout in one batch keeps the other's results", async () => {
    // The 5 answers of MarCo's real Gemini scan of Tally: 26,448 characters in all.
    const scan = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../fixtures/samples/tally-scan-answers.json"), "utf8")) as {
      answers: { answer: string }[];
    };
    const runs = scan.answers.map((a) => ({ answer: a.answer }));
    expect(runs.reduce((n, r) => n + r.answer.length, 0)).toBeGreaterThan(ANALYSIS_BATCH_CHARS);
    expect([analysisBatchEnd(runs, 0), analysisBatchEnd(runs, 2)]).toEqual([2, 5]); // 2 answers, then 3
    // Short answers are read in one call; a single very long answer is still read on its own.
    expect(analysisBatchEnd(Array(5).fill({ answer: "x".repeat(2000) }), 0)).toBe(5);
    expect(analysisBatchEnd([{ answer: "x".repeat(40_000) }, { answer: "y" }], 0)).toBe(1);

    let answerIndex = 0;
    let failBatchOf = 0; // answers in the batch that times out (0 = none)
    const analysisCalls: number[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const ok = (json: unknown) => new Response(JSON.stringify(json), { status: 200 });
      if (url.endsWith("/map")) return ok({ results: ["https://tallyleaf.example/pricing"] });
      if (url.endsWith("/extract")) {
        return ok({ results: body.urls.map((u: string) => ({ url: u, raw_content: page(new URL(u).pathname), title: "Tallyleaf" })) });
      }
      const prompt: string = body.contents[0].parts[0].text;
      const reply = (text: string) => ok({ candidates: [{ content: { parts: [{ text }] } }], modelVersion: "m" });
      if (body.tools) {
        const text = scan.answers[answerIndex++ % 5].answer;
        return ok({ candidates: [{ content: { parts: [{ text }] }, groundingMetadata: { groundingChunks: [] } }], modelVersion: "m" });
      }
      if (prompt.includes("Extract the company's key facts")) {
        return reply(JSON.stringify({ brand: { name: "Tallyleaf", category: "carbon accounting software", competitors: [] }, facts: [] }));
      }
      const ids = [...prompt.matchAll(/<answer id="([^"]+)">/g)].map((m) => m[1]);
      analysisCalls.push(ids.length);
      if (ids.length === failBatchOf) throw new DOMException("The operation timed out.", "AbortError");
      return reply(JSON.stringify({ answers: ids.map((id) => ({ id, claims: [], relevantFactIds: [] })) }));
    });

    const mode = resolveMode({ GEMINI_API_KEY: "k" });
    const s = await startSnapshot("https://tallyleaf.example", mode);
    if (!s.ok) throw new Error(s.error);
    failBatchOf = 3; // the second batch (3 answers) times out
    const first = await runSnapshotToEnd(s.auditId, mode);
    expect(first.status).not.toBe("done");
    // The first batch (2 answers) was read once and its results kept.
    expect(analysisCalls[0]).toBe(2);
    const kept = (await getSnapshotBundle(s.auditId))!;
    expect(kept.progress).toMatchObject({ step: "classifying", index: 2 });
    expect(kept.runs.slice(0, 2).every((r) => r.analysis)).toBe(true);
    expect(kept.runs.slice(2).some((r) => r.analysis)).toBe(false);

    // "Try again": only the failed batch is read again.
    failBatchOf = 0;
    const callsBefore = analysisCalls.length;
    const done = await runSnapshotToEnd(s.auditId, mode);
    vi.unstubAllGlobals();
    expect(done.status).toBe("done");
    expect(analysisCalls.slice(callsBefore)).toEqual([3]);
    expect(analysisCalls.every((n) => n === 2 || n === 3)).toBe(true);
    expect((await getSnapshotBundle(s.auditId))!.runs.every((r) => r.analysis)).toBe(true);
  });
});
