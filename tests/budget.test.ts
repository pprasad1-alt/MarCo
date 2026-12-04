import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { advanceSnapshot, MAX_WAITS_IN_A_ROW, startSnapshot } from "@/lib/audit";
import { generateText, geminiTiming } from "@/lib/gemini";
import { resolveMode } from "@/lib/mode";
import { runWithStepContext, STEP_BUDGET_MS, WaitAndRetry } from "@/lib/step-context";
import { getSnapshotBundle } from "@/lib/store";

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "marco-budget-"));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => {
  vi.stubEnv("MARCO_DATA_DIR", dir);
  vi.stubEnv("GEMINI_API_KEY", "test-gemini");
  vi.stubEnv("TAVILY_API_KEY", "test-tavily");
  vi.stubEnv("GEMINI_MODEL_ID", "audited-model");
  vi.stubEnv("GEMINI_TRANSPORT", "");
  geminiTiming.waitForRateLimit = true;
});
afterEach(() => {
  geminiTiming.waitForRateLimit = false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const ok = (json: unknown) => new Response(JSON.stringify(json), { status: 200 });
const rateLimited = (seconds: number) =>
  new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED", message: "per minute", details: [{ retryDelay: `${seconds}s` }] } }), {
    status: 429,
  });
const answer = (text: string) => ok({ candidates: [{ content: { parts: [{ text }] } }], modelVersion: "audited-model" });

describe("step time budget", () => {
  it("a rate-limit wait that won't fit in the step is handed back as 'retry in Xs' instead of waiting", async () => {
    vi.useFakeTimers();
    let calls = 0;
    vi.stubGlobal("fetch", async () => (calls++, rateLimited(40)));
    const started = Date.now();
    const err = await runWithStepContext(STEP_BUDGET_MS, () => generateText({ prompt: "q" })).catch((e) => e);
    expect(err).toBeInstanceOf(WaitAndRetry);
    expect(err).toMatchObject({ waitMs: 40000, reason: "rate_limit" });
    expect(Date.now() - started).toBe(0); // didn't sit waiting
    expect(calls).toBe(1);
  });

  it("a short rate-limit wait that fits is waited out, then the call succeeds", async () => {
    vi.useFakeTimers();
    const replies = [rateLimited(5), answer("ok")];
    vi.stubGlobal("fetch", async () => replies.shift()!);
    const started = Date.now();
    const p = runWithStepContext(STEP_BUDGET_MS, () => generateText({ prompt: "q" }));
    await vi.advanceTimersByTimeAsync(5000);
    expect((await p).text).toBe("ok");
    expect(Date.now() - started).toBe(5000);
  });

  it("a slow call is cut off before the budget runs out, and the step is handed back", async () => {
    vi.useFakeTimers();
    // Gemini never answers: only the timeout ends the call.
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      return new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))));
    });
    const started = Date.now();
    let endedAt = 0;
    const p = runWithStepContext(STEP_BUDGET_MS, () => generateText({ prompt: "q" })).catch((e) => {
      endedAt = Date.now();
      return e;
    });
    await vi.advanceTimersByTimeAsync(60_000);
    const err = await p;
    expect(err).toBeInstanceOf(WaitAndRetry);
    expect(err.reason).toBe("time_budget");
    // Ended within the 50-second budget, well inside Vercel's 60 seconds.
    expect(endedAt - started).toBeLessThanOrEqual(STEP_BUDGET_MS);
  });
});

describe("waiting status in an audit", () => {
  /** A live snapshot whose answer calls are rate-limited while `limited` is true. */
  function fakeServices(state: { limited: boolean; geminiCalls: number }) {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (url.endsWith("/map")) return ok({ results: [] });
      if (url.endsWith("/extract")) {
        const text = Array.from({ length: 40 }, (_, i) => `Acme helps teams plan work, line ${i}.`).join("\n");
        return ok({ results: body.urls.map((u: string) => ({ url: u, raw_content: text })) });
      }
      state.geminiCalls++;
      if (body.tools && state.limited) return rateLimited(40);
      if (body.tools) return answer("Some tools. Acme is one.");
      const prompt: string = body.contents[0].parts[0].text;
      if (prompt.includes("Extract the company's key facts")) {
        return answer(JSON.stringify({ brand: { name: "Acme", category: "planning software", competitors: [] }, facts: [] }));
      }
      const ids = [...prompt.matchAll(/<answer id="([^"]+)">/g)].map((m) => m[1]);
      return answer(JSON.stringify({ answers: ids.map((id) => ({ id, claims: [], relevantFactIds: [] })) }));
    });
  }

  it("saves progress, says how long to wait, doesn't call Gemini early, then carries on", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const state = { limited: true, geminiCalls: 0 };
    fakeServices(state);
    const mode = resolveMode({ GEMINI_API_KEY: "k" });
    const s = await startSnapshot("https://acme.example", mode);
    if (!s.ok) throw new Error(s.error);
    await advanceSnapshot(s.auditId, mode); // reading
    await advanceSnapshot(s.auditId, mode); // crawl checks (off under tests: no requests)
    await advanceSnapshot(s.auditId, mode); // facts
    const waiting = await advanceSnapshot(s.auditId, mode); // first question: rate-limited
    expect(waiting).toMatchObject({ status: "waiting", step: "asking", index: 0, error: null });
    expect(waiting.waitSeconds).toBe(40);

    // Called again too early (e.g. a reload): no Gemini call, just the time left.
    const calls = state.geminiCalls;
    vi.setSystemTime(Date.now() + 10_000);
    expect(await advanceSnapshot(s.auditId, mode)).toMatchObject({ status: "waiting", waitSeconds: 30 });
    expect(state.geminiCalls).toBe(calls);

    // After the wait, it carries on from the same question.
    vi.setSystemTime(Date.now() + 31_000);
    state.limited = false;
    expect(await advanceSnapshot(s.auditId, mode)).toMatchObject({ status: "running", step: "asking", index: 1 });
    expect((await getSnapshotBundle(s.auditId))!.runs).toHaveLength(1);
  });

  it("stops with a plain error after too many waits in a row", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const state = { limited: true, geminiCalls: 0 };
    fakeServices(state);
    const mode = resolveMode({ GEMINI_API_KEY: "k" });
    const s = await startSnapshot("https://acme2.example", mode);
    if (!s.ok) throw new Error(s.error);
    await advanceSnapshot(s.auditId, mode); // reading
    await advanceSnapshot(s.auditId, mode); // crawl checks
    await advanceSnapshot(s.auditId, mode); // facts
    let status = await advanceSnapshot(s.auditId, mode);
    for (let i = 0; i < MAX_WAITS_IN_A_ROW && status.status === "waiting"; i++) {
      vi.setSystemTime(Date.now() + 41_000);
      status = await advanceSnapshot(s.auditId, mode);
    }
    expect(status.status).toBe("failed");
    expect(status.error).toMatch(/usage limit/i);
  });
});
