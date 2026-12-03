/**
 * The network side of "Can AI tools read your site?": plain GET requests to the company's own
 * site (robots.txt, sitemap.xml, llms.txt, the homepage and up to 5 key pages). No AI.
 *
 * Safety (CLAUDE.md build rules): http/https only; the company's own domain only (www. or not);
 * every address resolved and refused if it points to a private, loopback or internal network
 * (checked again on each redirect); a time limit per request and for the whole check; a size
 * limit per response; an honest user agent (never pretends to be an AI crawler).
 */
import { lookup } from "node:dns/promises";
import { hasNoindex, needsScripts, robotsReport, structuredData } from "@/lib/crawl";
import { siteUrl } from "@/lib/site";
import { timeLeft } from "@/lib/step-context";
import type { CrawlReport, CrawlStatus } from "@/lib/types";
import { isPrivateAddress, validateUrl } from "@/lib/url";

const isTest = () => process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);

/** Swappable in tests. `enabled` is off under the test runner unless a test turns it on. */
export const crawlDeps = {
  enabled: !isTest(),
  fetch: (url: string, init: RequestInit) => fetch(url, init),
  lookup: async (host: string): Promise<string[]> => (await lookup(host, { all: true })).map((a) => a.address),
};

export const CRAWL_LIMITS = { requestMs: 8000, totalMs: 20000, maxBytes: 1_500_000, maxRedirects: 3, maxKeyPages: 5 };

const userAgent = () => `MarCo/1.0 (+${siteUrl()}/ai-visibility-checklist)`;
const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");

export type Fetched = { status: number | null; finalUrl: string; text: string | null; xRobotsTag: string | null; contentType: string | null; redirected: boolean };

const failed = (url: string): Fetched => ({ status: null, finalUrl: url, text: null, xRobotsTag: null, contentType: null, redirected: false });

/** True when the address is a public http(s) URL on the company's own site, resolving only to public IPs. */
export async function safeTarget(url: string, siteHost: string): Promise<boolean> {
  const v = validateUrl(url);
  if (!v.ok || !/^https?:\/\//i.test(url) || bare(v.hostname) !== bare(siteHost)) return false;
  try {
    const ips = await crawlDeps.lookup(v.hostname);
    return ips.length > 0 && !ips.some(isPrivateAddress);
  } catch {
    return false;
  }
}

async function readCapped(res: Response): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    size += value.length;
    if (size >= CRAWL_LIMITS.maxBytes) {
      await reader.cancel().catch(() => undefined);
      break;
    }
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/** GET one page on the company's site, following up to 3 same-site redirects. Never throws. */
export async function safeGet(url: string, siteHost: string): Promise<Fetched> {
  let current = url;
  let redirected = false;
  for (let hop = 0; hop <= CRAWL_LIMITS.maxRedirects; hop++) {
    if (!(await safeTarget(current, siteHost))) {
      // A redirect off the company's site: report where it went, without following it.
      return redirected ? { ...failed(current), status: 301, redirected: true } : failed(url);
    }
    const budget = Math.min(CRAWL_LIMITS.requestMs, timeLeft() - 1500);
    if (budget < 1000) return failed(url);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), budget);
    try {
      const res = await crawlDeps.fetch(current, {
        method: "GET",
        redirect: "manual",
        headers: { "User-Agent": userAgent(), Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5" },
        signal: controller.signal,
        cache: "no-store",
      });
      const location = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && location) {
        current = new URL(location, current).toString();
        redirected = true;
        continue;
      }
      const text = await readCapped(res);
      return { status: res.status, finalUrl: current, text, xRobotsTag: res.headers.get("x-robots-tag"), contentType: res.headers.get("content-type"), redirected };
    } catch {
      return failed(url);
    } finally {
      clearTimeout(timer);
    }
  }
  return { ...failed(current), status: 310, redirected: true }; // too many redirects
}

const looksLikeHtml = (text: string) => /^\s*(<!doctype html|<html|<head|<body)/i.test(text);

function fileStatus(got: Fetched, isRightKind: (text: string) => boolean): CrawlStatus {
  if (got.status === null) return "unknown";
  if (got.status === 404 || got.status === 410) return "missing";
  if (got.status >= 200 && got.status < 300 && got.text !== null) return isRightKind(got.text) ? "present" : "missing";
  return "unknown";
}

/**
 * Runs every check for one site. Returns null when checks are turned off (tests), so the
 * report simply has no "Can AI tools read your site?" section. Individual failures become
 * "Couldn't be checked"; nothing here stops the snapshot.
 */
export async function crawlSite(input: { homepage: string; keyPages: string[]; rendered?: Record<string, string> }): Promise<CrawlReport | null> {
  if (!crawlDeps.enabled) return null;
  const home = new URL(input.homepage);
  const origin = home.origin;
  const host = home.hostname;
  const keyPages = [...new Set(input.keyPages.filter((u) => {
    try {
      const x = new URL(u);
      return bare(x.hostname) === bare(host) && x.href !== home.href;
    } catch {
      return false;
    }
  }))].slice(0, CRAWL_LIMITS.maxKeyPages);
  const pageUrls = [`${origin}/`, ...keyPages];

  const work = Promise.all([
    safeGet(`${origin}/robots.txt`, host),
    safeGet(`${origin}/sitemap.xml`, host),
    safeGet(`${origin}/llms.txt`, host),
    Promise.all(pageUrls.map((u) => safeGet(u, host))),
  ]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), Math.min(CRAWL_LIMITS.totalMs, Math.max(0, timeLeft() - 1000)));
  });
  const result = await Promise.race([work, timeout]);
  clearTimeout(timer);

  const paths = keyPages.map((u) => new URL(u).pathname);
  if (!result) {
    return {
      checkedAt: new Date().toISOString(),
      site: origin,
      robots: robotsReport(null, "unknown", paths),
      pages: pageUrls.map((url) => ({ url, reach: "unknown", httpStatus: null, finalUrl: null, noindex: false, needsScripts: null, structuredTypes: [], structuredInvalid: 0 })),
      sitemap: "unknown",
      llmsTxt: "unknown",
    };
  }
  const [robots, sitemap, llms, pages] = result;

  // robots.txt: a 4xx means "no rules" (everything allowed); a 5xx or no answer means we can't say.
  const robotsFile: "found" | "missing" | "unknown" =
    robots.status !== null && robots.status >= 200 && robots.status < 300 && robots.text !== null && !looksLikeHtml(robots.text)
      ? "found"
      : robots.status !== null && robots.status >= 400 && robots.status < 500
        ? "missing"
        : robots.status !== null && robots.status >= 200 && robots.status < 300
          ? "missing" // an HTML page served at /robots.txt has no rules
          : "unknown";

  let sitemapStatus = fileStatus(sitemap, (t) => /<(urlset|sitemapindex)\b/i.test(t));
  if (sitemapStatus !== "present" && robotsFile === "found" && /^\s*sitemap\s*:/im.test(robots.text ?? "")) sitemapStatus = "present";

  return {
    checkedAt: new Date().toISOString(),
    site: origin,
    robots: robotsReport(robots.text, robotsFile, paths),
    pages: pages.map((got, i) => {
      const url = pageUrls[i];
      const ok = got.status !== null && got.status >= 200 && got.status < 300;
      const reach = got.status === null ? "unknown" : got.redirected && (ok || got.status === 301) ? "redirected" : ok ? "loads" : "error";
      const html = ok ? (got.text ?? "") : "";
      const sd = structuredData(html);
      return {
        url,
        reach,
        httpStatus: got.status === 310 ? null : got.status,
        finalUrl: got.redirected ? got.finalUrl : null,
        noindex: ok ? hasNoindex(html, got.xRobotsTag) : false,
        needsScripts: ok ? needsScripts(html, input.rendered?.[url] ?? input.rendered?.[url.replace(/\/$/, "")]) : null,
        structuredTypes: sd.types,
        structuredInvalid: sd.invalid,
      };
    }),
    sitemap: sitemapStatus,
    llmsTxt: fileStatus(llms, (t) => !looksLikeHtml(t) && t.trim().length > 0),
  };
}
