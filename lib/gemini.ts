/**
 * Gemini API client (server-side only; no extra library).
 *
 * - generateJson: structured output, validated with zod, retried once if the JSON is invalid.
 * - generateText: a plain answer (used by Simulation mode).
 * - generateGrounded: an answer with Google Search grounding (Gemini audit mode),
 *   returning the raw grounding metadata and the citations exactly as returned.
 *
 * Busy, rate-limited or slow responses are retried with growing pauses, then
 * reported as an error. Nothing is ever invented in place of a failed call.
 *
 * Transport: the standard endpoint with the `x-goog-api-key` header (used on
 * Vercel). GEMINI_TRANSPORT=openai switches non-grounded calls to Google's
 * OpenAI-compatible endpoint (Bearer token), used only for local testing where
 * the key can't be sent in that header. Grounding needs the standard endpoint.
 */
import { z } from "zod";
import type { RawCitation } from "@/lib/types";

const BASE = "https://generativelanguage.googleapis.com/v1beta";

export type GeminiErrorKind = "quota" | "daily_quota" | "grounding_unavailable" | "overloaded" | "timeout" | "invalid_output" | "auth" | "other";

export class GeminiError extends Error {
  constructor(
    public kind: GeminiErrorKind,
    message: string,
    public status?: number,
  ) {
    super(message);
    this.name = "GeminiError";
  }
  /** For per-minute limits: how long Google asked us to wait. */
  retryAfterMs?: number;
}

/** Plain-language messages shown to the user. */
export const GEMINI_ERROR_MESSAGES: Record<GeminiErrorKind, string> = {
  quota: "Gemini's usage limit was reached (too many requests). Please wait a minute and try again.",
  daily_quota:
    "Gemini's daily limit for this model has been used up (it resets at midnight Pacific time). Use a saved demo backup, or enable billing on the Google AI Studio key for higher limits.",
  grounding_unavailable:
    "Gemini couldn't use Google Search grounding with this API key (it may need billing enabled). You can run this audit as a simulation instead, clearly labelled.",
  overloaded: "Gemini is very busy right now. Your progress is saved, so please try again in a moment.",
  timeout: "Gemini took too long to answer. Your progress is saved, so please try again.",
  invalid_output: "Gemini returned data in an unexpected format twice, so MarCo didn't use it. Please try again.",
  auth: "The Gemini API key was rejected. Check GEMINI_API_KEY in the project settings.",
  other: "Something went wrong talking to Gemini. Please try again.",
};

export function geminiConfig() {
  const model = process.env.GEMINI_MODEL_ID?.trim() || "gemini-4-hydrogen";
  return {
    apiKey: process.env.GEMINI_API_KEY?.trim() ?? "",
    /** The model being audited: it writes the answers buyers would see. */
    model,
    /**
     * Optional lighter model for MarCo's own behind-the-scenes work (reading facts,
     * reading answers, checking the website). Saves the audited model's quota.
     */
    helperModel: process.env.GEMINI_HELPER_MODEL?.trim() || model,
    transport: process.env.GEMINI_TRANSPORT === "openai" ? ("openai" as const) : ("native" as const),
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isTest = () => process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);

function classify(status: number, body: string): GeminiError {
  const text = body.slice(0, 500);
  if (status === 429 || /RESOURCE_EXHAUSTED/.test(body)) {
    const daily = /per day|PerDay/i.test(body) && !/per minute|PerMinute/i.test(body);
    const err = new GeminiError(daily ? "daily_quota" : "quota", `Gemini quota: ${text}`, status);
    // Google says how long to wait, e.g. "retryDelay": "23s".
    const delay = body.match(/"retryDelay":\s*"(\d+(?:\.\d+)?)s"/)?.[1] ?? body.match(/retry in (\d+(?:\.\d+)?)s/i)?.[1];
    err.retryAfterMs = delay ? Math.ceil(Number(delay) * 1000) : undefined;
    return err;
  }
  if (status === 401 || /API_KEY_INVALID|UNAUTHENTICATED/.test(body)) return new GeminiError("auth", `Gemini auth: ${text}`, status);
  if (/google_search|grounding|billing|BILLING|PERMISSION_DENIED/i.test(body) && (status === 400 || status === 403)) {
    return new GeminiError("grounding_unavailable", `Gemini grounding: ${text}`, status);
  }
  if (status === 503 || status === 500 || status === 502 || status === 504) return new GeminiError("overloaded", `Gemini busy: ${text}`, status);
  return new GeminiError("other", `Gemini HTTP ${status}: ${text}`, status);
}

/** POST with a timeout and retries for busy/slow/rate-limited responses. */
async function post(url: string, headers: Record<string, string>, body: unknown, timeoutMs = 45000): Promise<unknown> {
  const pauses = isTest() ? [0, 0] : [1500, 4000];
  let last: GeminiError | null = null;
  for (let attempt = 0; attempt <= pauses.length; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
        signal: controller.signal,
        cache: "no-store",
      });
      const text = await res.text();
      if (res.ok) return JSON.parse(text);
      last = classify(res.status, text);
      // Only busy and per-minute rate-limit errors are worth retrying; the rest won't change.
      if (last.kind !== "overloaded" && last.kind !== "quota") throw last;
      // Per-minute limit: wait as long as Google asks (up to 30s, to stay inside one step), once.
      if (last.kind === "quota" && attempt === 0 && !isTest()) {
        await sleep(Math.min(last.retryAfterMs ?? 20000, 30000));
        continue;
      }
    } catch (err) {
      if (err instanceof GeminiError && err.kind !== "overloaded" && err.kind !== "quota") throw err;
      if (err instanceof GeminiError) last = err;
      else if ((err as Error).name === "AbortError") last = new GeminiError("timeout", "Gemini timed out");
      else last = new GeminiError("other", `Couldn't reach Gemini: ${(err as Error).message}`);
    } finally {
      clearTimeout(timer);
    }
    if (attempt < pauses.length) await sleep(pauses[attempt]);
  }
  throw last ?? new GeminiError("other", "Gemini request failed");
}

type Call = { system?: string; prompt: string; temperature?: number; json?: boolean; model?: string };

async function callNative({ system, prompt, temperature = 0.2, json = false, model: modelOverride }: Call, tools?: unknown[]) {
  const { apiKey, model: defaultModel } = geminiConfig();
  const model = modelOverride ?? defaultModel;
  if (!apiKey) throw new GeminiError("auth", "GEMINI_API_KEY is not set");
  const body = {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { temperature, ...(json ? { responseMimeType: "application/json" } : {}) },
    ...(tools ? { tools } : {}),
  };
  return (await post(`${BASE}/models/${encodeURIComponent(model)}:generateContent`, { "x-goog-api-key": apiKey }, body)) as NativeResponse;
}

async function callOpenAi({ system, prompt, temperature = 0.2, json = false, model: modelOverride }: Call): Promise<string> {
  const { apiKey, model: defaultModel } = geminiConfig();
  const model = modelOverride ?? defaultModel;
  const res = (await post(
    `${BASE}/openai/chat/completions`,
    { Authorization: `Bearer ${apiKey || "proxy-injected"}` },
    {
      model,
      temperature,
      messages: [...(system ? [{ role: "system", content: system }] : []), { role: "user", content: prompt }],
      ...(json ? { response_format: { type: "json_object" } } : {}),
    },
  )) as { choices?: { message?: { content?: string } }[] };
  return res.choices?.[0]?.message?.content ?? "";
}

type NativeResponse = {
  candidates?: {
    content?: { parts?: { text?: string }[] };
    groundingMetadata?: {
      groundingChunks?: { web?: { uri?: string; title?: string } }[];
      webSearchQueries?: string[];
      [k: string]: unknown;
    };
    finishReason?: string;
  }[];
  modelVersion?: string;
  promptFeedback?: { blockReason?: string };
};

function textOf(res: NativeResponse): string {
  return (res.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
}

/** A plain text answer. */
export async function generateText(call: Omit<Call, "json">): Promise<{ text: string; modelId: string }> {
  const { transport, model } = geminiConfig();
  if (transport === "openai") return { text: (await callOpenAi(call)).trim(), modelId: model };
  const res = await callNative(call);
  const text = textOf(res);
  if (!text) throw new GeminiError("other", `Gemini returned an empty answer (${res.promptFeedback?.blockReason ?? res.candidates?.[0]?.finishReason ?? "unknown"})`);
  return { text, modelId: res.modelVersion ?? model };
}

function parseJsonText(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  return JSON.parse(cleaned);
}

/** Structured output, validated with zod. Invalid output is retried once, then reported. */
export async function generateJson<T>(schema: z.ZodType<T>, call: Omit<Call, "json">): Promise<T> {
  const { transport, helperModel } = geminiConfig();
  call = { model: helperModel, ...call };
  let problem = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt = problem
      ? `${call.prompt}\n\nYour previous reply could not be used (${problem}). Reply again with valid JSON only, matching the requested shape exactly.`
      : call.prompt;
    const text = transport === "openai" ? await callOpenAi({ ...call, prompt, json: true }) : textOf(await callNative({ ...call, prompt, json: true }));
    try {
      const parsed = schema.safeParse(parseJsonText(text));
      if (parsed.success) return parsed.data;
      problem = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    } catch {
      problem = "the reply was not valid JSON";
    }
  }
  throw new GeminiError("invalid_output", `Gemini output failed validation twice: ${problem}`);
}

export type GroundedAnswer = {
  text: string;
  modelId: string;
  /** Exactly as returned by the API (redirect URLs with the site's domain as title). */
  citations: RawCitation[];
  /** The raw grounding metadata, stored unchanged. */
  groundingMetadata: Record<string, unknown> | null;
};

/** An answer using Google Search grounding (Gemini audit mode). */
export async function generateGrounded(prompt: string): Promise<GroundedAnswer> {
  const { transport, model } = geminiConfig();
  if (transport === "openai") {
    throw new GeminiError(
      "grounding_unavailable",
      "Google Search grounding isn't available through the OpenAI-compatible endpoint (local testing transport).",
    );
  }
  const res = await callNative({ prompt, temperature: 1 }, [{ google_search: {} }]);
  const text = textOf(res);
  if (!text) throw new GeminiError("other", `Gemini returned an empty answer (${res.candidates?.[0]?.finishReason ?? "unknown"})`);
  const meta = res.candidates?.[0]?.groundingMetadata ?? null;
  const citations: RawCitation[] = (meta?.groundingChunks ?? []).flatMap((c) =>
    c.web?.uri ? [{ url: c.web.uri, ...(c.web.title ? { title: c.web.title } : {}) }] : [],
  );
  return { text, modelId: res.modelVersion ?? model, citations, groundingMetadata: meta };
}
