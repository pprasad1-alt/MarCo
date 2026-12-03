/**
 * "Can AI tools read your site?": the pure parts of the crawlability checks.
 * No network and no AI here (lib/crawl-fetch.ts does the requests): robots.txt rules,
 * page signals (noindex, text that needs scripts, structured data) and the report.
 *
 * Wording rule (CLAUDE.md voice guide): factual only. "GPTBot is blocked by robots.txt",
 * never "this is why you were left out".
 */
import type { CrawlReport, CrawlStatus } from "@/lib/types";

/** Well-known AI crawlers and what each company says it is for (summarised from their own documentation). */
export const AI_CRAWLERS: { token: string; company: string; purpose: string }[] = [
  { token: "GPTBot", company: "OpenAI", purpose: "OpenAI's crawler for training its models." },
  { token: "OAI-SearchBot", company: "OpenAI", purpose: "Finds pages to show in ChatGPT's search results." },
  { token: "ChatGPT-User", company: "OpenAI", purpose: "Opens a page when a ChatGPT user asks it to." },
  { token: "ClaudeBot", company: "Anthropic", purpose: "Anthropic's crawler for training its models." },
  { token: "Claude-SearchBot", company: "Anthropic", purpose: "Finds pages to improve Claude's search results." },
  { token: "Claude-User", company: "Anthropic", purpose: "Opens a page when a Claude user asks it to." },
  { token: "Google-Extended", company: "Google", purpose: "Controls whether Google may use your pages for its Gemini models. Separate from Google Search." },
  { token: "Googlebot", company: "Google", purpose: "Google Search's crawler. Pages it can't read can't appear in Google Search." },
  { token: "PerplexityBot", company: "Perplexity", purpose: "Finds pages to show in Perplexity's search results." },
  { token: "CCBot", company: "Common Crawl", purpose: "Builds Common Crawl, a public web archive used by many AI projects." },
];

// ---------------------------------------------------------------------------
// robots.txt (RFC 9309)
// ---------------------------------------------------------------------------

export type RobotsRule = { allow: boolean; path: string };
export type RobotsGroup = { agents: string[]; rules: RobotsRule[] };

/** Reads robots.txt into groups of user agents and their rules. Unknown lines are ignored. */
export function parseRobots(text: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const raw of text.replace(/^﻿/, "").split(/\r?\n|\r/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === "user-agent") {
      // Consecutive user-agent lines share one group; one after rules starts a new group.
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (key === "allow" || key === "disallow") {
      lastWasAgent = false;
      if (!current) continue; // a rule before any user-agent line applies to no one
      // An empty Disallow means "allow everything": it adds no rule.
      if (key === "disallow" && value === "") continue;
      if (key === "allow" && value === "") continue;
      current.rules.push({ allow: key === "allow", path: value });
    } else {
      lastWasAgent = false;
    }
  }
  return groups;
}

/** The rules that apply to a crawler: its own group(s), else the "*" group(s), else none. */
export function rulesFor(groups: RobotsGroup[], token: string): RobotsRule[] {
  const t = token.toLowerCase();
  const own = groups.filter((g) => g.agents.some((a) => a === t || a.split("/")[0] === t));
  const chosen = own.length ? own : groups.filter((g) => g.agents.includes("*"));
  return chosen.flatMap((g) => g.rules);
}

/** robots.txt path pattern ("*" any characters, "$" end of path) to a regular expression. */
function patternRegex(path: string): RegExp {
  const anchored = path.endsWith("$");
  const body = (anchored ? path.slice(0, -1) : path)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
}

/** May this crawler read this path? The longest matching rule wins; on a tie, Allow wins. */
export function isAllowed(groups: RobotsGroup[], token: string, path: string): boolean {
  let best: RobotsRule | null = null;
  for (const rule of rulesFor(groups, token)) {
    if (!patternRegex(rule.path).test(path)) continue;
    const longer = !best || rule.path.length > best.path.length;
    const tieAllow = best && rule.path.length === best.path.length && rule.allow && !best.allow;
    if (longer || tieAllow) best = rule;
  }
  return best ? best.allow : true;
}

/** Each AI crawler's status for the homepage and key pages. */
export function robotsReport(robotsText: string | null | undefined, file: "found" | "missing" | "unknown", paths: string[]): CrawlReport["robots"] {
  const unique = [...new Set(["/", ...paths])];
  if (file !== "found") {
    // No robots.txt means nothing is blocked; an unreadable one means we can't say.
    const status: CrawlStatus = file === "missing" ? "allowed" : "unknown";
    return { file, crawlers: AI_CRAWLERS.map((c) => ({ token: c.token, status, blockedPaths: [] })) };
  }
  const groups = parseRobots(robotsText ?? "");
  return {
    file,
    crawlers: AI_CRAWLERS.map((c) => {
      const blocked = unique.filter((p) => !isAllowed(groups, c.token, p));
      const status: CrawlStatus = blocked.length === 0 ? "allowed" : blocked.length === unique.length ? "blocked" : "partly_blocked";
      return { token: c.token, status, blockedPaths: status === "partly_blocked" ? blocked : [] };
    }),
  };
}

// ---------------------------------------------------------------------------
// Page signals
// ---------------------------------------------------------------------------

/** "noindex" in a robots meta tag (or a meta tag for any crawler), or in the X-Robots-Tag header. */
export function hasNoindex(html: string, xRobotsTag?: string | null): boolean {
  if (xRobotsTag && /\b(noindex|none)\b/i.test(xRobotsTag)) return true;
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const name = tag.match(/\bname\s*=\s*["']?([^"'\s>]+)/i)?.[1]?.toLowerCase() ?? "";
    const content = tag.match(/\bcontent\s*=\s*["']([^"']*)["']/i)?.[1] ?? "";
    if ((name === "robots" || name === "googlebot" || name.endsWith("bot")) && /\b(noindex|none)\b/i.test(content)) return true;
  }
  return false;
}

/** The words a reader sees in the HTML as sent (no scripts run): scripts, styles and tags removed. */
export function visibleText(html: string): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&[a-z]+;|&#\d+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const words = (s: string) => (s.match(/[A-Za-z0-9$€£%]+/g) ?? []).length;
const PRICE = /(?:[$€£]\s?\d|\d\s?(?:usd|eur|gbp)\b)/i;

/**
 * Does key text only appear after scripts run? Compares the plain HTML with what MarCo's page
 * reader (Tavily, which runs pages fully) saw. True when the plain HTML has under 30% of the words,
 * or the reader saw prices that the plain HTML doesn't contain. Null when there's nothing to compare.
 */
export function needsScripts(html: string, renderedText: string | null | undefined): boolean | null {
  if (!renderedText || words(renderedText) < 80) return null;
  const plain = visibleText(html);
  if (words(plain) < words(renderedText) * 0.3) return true;
  if (PRICE.test(renderedText) && !PRICE.test(plain)) return true;
  return false;
}

/** schema.org types in the page's JSON-LD blocks, and how many blocks couldn't be read. */
export function structuredData(html: string): { types: string[]; invalid: number } {
  const types = new Set<string>();
  let invalid = 0;
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    const o = node as Record<string, unknown>;
    const t = o["@type"];
    for (const v of Array.isArray(t) ? t : [t]) if (typeof v === "string") types.add(v.replace(/^https?:\/\/schema\.org\//, ""));
    if (o["@graph"]) visit(o["@graph"]);
    for (const key of ["offers", "mainEntity", "publisher", "author", "itemListElement"]) if (o[key]) visit(o[key]);
  };
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      visit(JSON.parse(m[1].trim()));
    } catch {
      invalid += 1;
    }
  }
  return { types: [...types].sort(), invalid };
}

// ---------------------------------------------------------------------------
// Report summary (for the report's one-line overview and tests)
// ---------------------------------------------------------------------------

export type CrawlSummary = { allowed: number; crawlers: number; readable: number; pages: number; organization: boolean };

export function crawlSummary(r: CrawlReport): CrawlSummary {
  const checked = r.robots.crawlers.filter((c) => c.status !== "unknown");
  return {
    allowed: checked.filter((c) => c.status === "allowed").length,
    crawlers: checked.length,
    readable: r.pages.filter((p) => (p.reach === "loads" || p.reach === "redirected") && !p.noindex && p.needsScripts !== true).length,
    pages: r.pages.filter((p) => p.reach !== "unknown").length,
    organization: r.pages.some((p) => p.structuredTypes.includes("Organization") || p.structuredTypes.includes("Corporation")),
  };
}

/** The mock report for the FlowOps sample (mock mode): one of each kind of result, no network. */
export function mockCrawlReport(site: string, keyPaths: string[] = ["/pricing", "/features", "/integrations"]): CrawlReport {
  const origin = new URL(site).origin;
  const robots = `User-agent: GPTBot\nDisallow: /\n\nUser-agent: CCBot\nDisallow: /\n\nUser-agent: *\nDisallow: /app/\n`;
  return {
    checkedAt: new Date().toISOString(),
    site: origin,
    robots: robotsReport(robots, "found", keyPaths),
    pages: [
      { url: `${origin}/`, reach: "loads", httpStatus: 200, finalUrl: null, noindex: false, needsScripts: false, structuredTypes: ["Organization", "WebSite"], structuredInvalid: 0 },
      ...keyPaths.map((p, i) => ({
        url: `${origin}${p}`,
        reach: "loads" as const,
        httpStatus: 200,
        finalUrl: null,
        noindex: false,
        // The pricing page shows prices only after scripts run (like a real case MarCo has seen).
        needsScripts: i === 0,
        structuredTypes: [] as string[],
        structuredInvalid: 0,
      })),
    ],
    sitemap: "present",
    llmsTxt: "missing",
  };
}
