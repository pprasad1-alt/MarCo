/**
 * Tavily client (server-side only): maps a site's pages, extracts their text,
 * and (Simulation mode) searches the web. Retries busy/slow responses, then errors.
 */
import { TAVILY_CREDIT_RULES, tavilyCost } from "@/lib/pricing-rates";
import { MIN_CALL_MS, recordUsage, timeLeft, WaitAndRetry } from "@/lib/step-context";
import type { ExtractedPage, UsageRecord } from "@/lib/types";

const BASE = "https://api.tavily.com";

export class TavilyError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
    this.name = "TavilyError";
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isTest = () => process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);

async function post<T>(path: string, body: unknown, timeoutMs = 40000): Promise<T> {
  const key = process.env.TAVILY_API_KEY?.trim();
  if (!key) throw new TavilyError("TAVILY_API_KEY is not set");
  const pauses = isTest() ? [0] : [2000];
  let last: TavilyError | null = null;
  for (let attempt = 0; attempt <= pauses.length; attempt++) {
    const left = timeLeft();
    // Not enough time left in this audit step: continue in the next request.
    if (left < MIN_CALL_MS) throw new WaitAndRetry(1000, "time_budget");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(timeoutMs, left - 1000));
    try {
      const res = await fetch(`${BASE}${path}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
        cache: "no-store",
      });
      const text = await res.text();
      if (res.ok) return JSON.parse(text) as T;
      last = new TavilyError(`Tavily HTTP ${res.status}: ${text.slice(0, 300)}`, res.status);
      if (res.status !== 429 && res.status < 500) throw last;
    } catch (err) {
      if (err instanceof WaitAndRetry) throw err;
      if (err instanceof TavilyError && err.status && err.status !== 429 && err.status < 500) throw err;
      last =
        err instanceof TavilyError
          ? err
          : new TavilyError((err as Error).name === "AbortError" ? "Tavily timed out" : `Couldn't reach Tavily: ${(err as Error).message}`);
    } finally {
      clearTimeout(timer);
    }
    if (attempt < pauses.length) await sleep(pauses[attempt]);
  }
  throw last ?? new TavilyError("Tavily request failed");
}

/** Records Tavily credits: as reported by Tavily when it says, otherwise estimated from its pricing rules. */
function logCredits(purpose: UsageRecord["purpose"], reported: number | undefined, estimate: number) {
  const credits = typeof reported === "number" ? reported : estimate;
  recordUsage({
    provider: "tavily",
    purpose,
    model: null,
    inputTokens: 0,
    outputTokens: 0,
    searchQueries: 0,
    credits,
    ...(typeof reported === "number" ? {} : { creditsEstimated: true }),
    estCostUsd: tavilyCost(credits),
  });
}

type Usage = { usage?: { credits?: number } };

/** The site's own pages (same host), as Tavily found them from the homepage. */
export async function mapSite(homepage: string): Promise<string[]> {
  const res = await post<{ results?: string[] } & Usage>("/map", { url: homepage, max_depth: 1, limit: 60, include_usage: true });
  const pages = res.results ?? [];
  logCredits("site_map", res.usage?.credits, Math.max(1, Math.ceil(pages.length / TAVILY_CREDIT_RULES.mapPagesPerCredit)));
  return pages;
}

const KEY_PAGES: { kind: string; pattern: RegExp; guesses: string[] }[] = [
  { kind: "pricing", pattern: /\/(pricing|plans|price)(\/|$|[?#])/i, guesses: ["/pricing"] },
  { kind: "product", pattern: /\/(features?|product|platform|solutions?|how-it-works)(\/|$|[?#])/i, guesses: ["/features", "/product"] },
  { kind: "integrations", pattern: /\/(integrations?|apps|marketplace|connectors?)(\/|$|[?#])/i, guesses: ["/integrations"] },
  { kind: "about", pattern: /\/(about|about-us|company|team)(\/|$|[?#])/i, guesses: ["/about", "/about-us"] },
  { kind: "customers", pattern: /\/(customers?|case-stud(y|ies)|testimonials|stories)(\/|$|[?#])/i, guesses: ["/customers", "/case-studies"] },
];

/**
 * Candidate pages to read: the homepage, the best match for each key page from
 * the site map, and the usual addresses for any key page the map missed (the
 * map varies between calls). Pages that don't exist simply fail to load.
 */
export function candidatePages(homepage: string, urls: string[]): { kind: string; urls: string[] }[] {
  const origin = new URL(homepage).origin;
  const found = pickKeyPages(homepage, urls).slice(1);
  return [
    { kind: "home", urls: [homepage] },
    ...KEY_PAGES.map(({ kind, pattern, guesses }) => {
      const mapped = found.filter((u) => pattern.test(new URL(u).pathname + "/"));
      return { kind, urls: mapped.length ? mapped.slice(0, 1) : guesses.map((g) => origin + g) };
    }),
  ];
}

/** Homepage plus up to 5 key pages (one each: pricing, product, integrations, about, customers). */
export function pickKeyPages(homepage: string, urls: string[]): string[] {
  const host = new URL(homepage).hostname.replace(/^www\./, "");
  const same = urls.filter((u) => {
    try {
      return new URL(u).hostname.replace(/^www\./, "") === host;
    } catch {
      return false;
    }
  });
  const picked = KEY_PAGES.flatMap(({ pattern }) => {
    const match = same.filter((u) => pattern.test(new URL(u).pathname + "/")).sort((a, b) => a.length - b.length)[0];
    return match ? [match] : [];
  });
  return [homepage, ...new Set(picked)].slice(0, 6);
}

/** Cleans extracted Markdown: drops images and very short navigation lines, caps length. */
export function cleanPageText(raw: string, maxChars = 14000): string {
  const lines = raw
    .split("\n")
    .map((l) => l.replace(/!\[[^\]]*\]\([^)]*\)/g, "").trim())
    .filter((l) => l.length > 0);
  const kept: string[] = [];
  for (const l of lines) {
    // Keep headings and real sentences; drop one- or two-word menu items.
    if (/^#/.test(l) || l.split(/\s+/).length >= 4 || /\$|\d/.test(l)) kept.push(l);
  }
  const text = kept.join("\n");
  if (text.length <= maxChars) return text;
  // Too long: keep price and plan lines first (they're often far down a pricing page), then fill in order.
  const priceLine = /[$€£]\s?\d|\d\s?(usd|eur)|per (month|user|seat|year)|\/mo\b|free (plan|trial|forever)|billed (annually|monthly)/i;
  const priority = kept.filter((l) => priceLine.test(l));
  const budget = Math.max(0, maxChars - priority.join("\n").length);
  const rest: string[] = [];
  let used = 0;
  for (const l of kept) {
    if (priceLine.test(l)) continue;
    if (used + l.length + 1 > budget) break;
    rest.push(l);
    used += l.length + 1;
  }
  // Original order is kept so the page still reads naturally.
  const keep = new Set([...priority, ...rest]);
  return `${kept.filter((l) => keep.has(l)).join("\n").slice(0, maxChars)}\n[…]`;
}

export async function extractPages(urls: string[]): Promise<ExtractedPage[]> {
  const res = await post<{ results?: { url: string; raw_content?: string; title?: string }[] } & Usage>("/extract", {
    urls,
    extract_depth: "basic",
    format: "markdown",
    include_usage: true,
  });
  const ok = res.results?.length ?? 0;
  logCredits("page_read", res.usage?.credits, ok ? Math.ceil(ok / TAVILY_CREDIT_RULES.extractUrlsPerCredit) : 0);
  return (res.results ?? []).map((r) => {
    const content = cleanPageText(r.raw_content ?? "");
    const title = r.title || content.match(/^#\s+(.+)$/m)?.[1] || new URL(r.url).pathname;
    return { url: r.url, title, content };
  });
}

export type SearchResult = { url: string; title: string; content: string };

/** Web search used by Simulation mode (never Google results scraping). */
export async function searchWeb(query: string, maxResults = 5): Promise<SearchResult[]> {
  const res = await post<{ results?: { url: string; title?: string; content?: string }[] } & Usage>("/search", {
    query,
    max_results: maxResults,
    search_depth: "basic",
    include_usage: true,
  });
  logCredits("web_search", res.usage?.credits, TAVILY_CREDIT_RULES.searchPerRequest);
  return (res.results ?? []).map((r) => ({ url: r.url, title: r.title ?? r.url, content: (r.content ?? "").slice(0, 1500) }));
}
