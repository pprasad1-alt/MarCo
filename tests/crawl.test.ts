/** "Can AI tools read your site?": robots.txt rules, page signals, safety rules and the snapshot step. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AI_CRAWLERS, crawlSummary, hasNoindex, isAllowed, mockCrawlReport, needsScripts, parseRobots, robotsReport, structuredData } from "@/lib/crawl";
import { crawlDeps, crawlSite, safeGet, safeTarget } from "@/lib/crawl-fetch";
import { STEPS_FOR } from "@/lib/steps";

describe("robots.txt rules", () => {
  const robots = `
# comment
User-agent: GPTBot
User-agent: CCBot
Disallow: /

User-agent: ClaudeBot
Disallow: /pricing
Allow: /pricing/public

User-agent: *
Disallow: /app/
Disallow: /*.pdf$
Disallow:
`;
  const groups = parseRobots(robots);

  it("groups consecutive user-agent lines and ignores comments and empty rules", () => {
    expect(groups.map((g) => g.agents)).toEqual([["gptbot", "ccbot"], ["claudebot"], ["*"]]);
    expect(groups[2].rules).toEqual([
      { allow: false, path: "/app/" },
      { allow: false, path: "/*.pdf$" },
    ]);
  });

  it("a crawler's own group wins over '*'; the longest rule wins; Allow wins a tie", () => {
    expect(isAllowed(groups, "GPTBot", "/")).toBe(false);
    expect(isAllowed(groups, "gptbot", "/features")).toBe(false); // names are case-insensitive
    expect(isAllowed(groups, "ClaudeBot", "/pricing")).toBe(false);
    expect(isAllowed(groups, "ClaudeBot", "/pricing/public")).toBe(true);
    expect(isAllowed(groups, "ClaudeBot", "/app/")).toBe(true); // its own group has no /app/ rule
    expect(isAllowed(groups, "PerplexityBot", "/app/x")).toBe(false); // falls back to "*"
    expect(isAllowed(groups, "PerplexityBot", "/guide.pdf")).toBe(false);
    expect(isAllowed(groups, "PerplexityBot", "/guide.pdf?x=1")).toBe(true); // "$" anchors the end
    expect(isAllowed(parseRobots("User-agent: *\nDisallow: /a\nAllow: /a"), "X", "/a")).toBe(true);
    expect(isAllowed([], "GPTBot", "/")).toBe(true);
  });

  it("reports each AI crawler as allowed, blocked or partly blocked for the homepage and key pages", () => {
    const r = robotsReport(robots, "found", ["/pricing", "/features"]);
    const by = Object.fromEntries(r.crawlers.map((c) => [c.token, c]));
    expect(r.crawlers).toHaveLength(AI_CRAWLERS.length);
    expect(by.GPTBot.status).toBe("blocked");
    expect(by.CCBot.status).toBe("blocked");
    expect(by.ClaudeBot).toMatchObject({ status: "partly_blocked", blockedPaths: ["/pricing"] });
    expect(by.OAISearchBot ?? by["OAI-SearchBot"]).toMatchObject({ status: "allowed" });
  });

  it("no robots.txt means nothing is blocked; an unreadable one means 'couldn't be checked'", () => {
    expect(robotsReport(null, "missing", []).crawlers.every((c) => c.status === "allowed")).toBe(true);
    expect(robotsReport(null, "unknown", []).crawlers.every((c) => c.status === "unknown")).toBe(true);
  });
});

describe("page signals", () => {
  it("finds noindex in a robots meta tag or the X-Robots-Tag header, not in 'index, follow'", () => {
    expect(hasNoindex('<meta name="robots" content="noindex, follow">')).toBe(true);
    expect(hasNoindex("<meta content='NOINDEX' name='googlebot'>")).toBe(true);
    expect(hasNoindex('<meta name="robots" content="index, follow">')).toBe(false);
    expect(hasNoindex("<p>noindex</p>", "noindex")).toBe(true);
    expect(hasNoindex("", "max-snippet:50")).toBe(false);
  });

  it("flags text or prices that only appear after scripts run", () => {
    const rendered = `${"Plan features and details for teams. ".repeat(20)} Pro costs $29 per month.`;
    expect(needsScripts(`<html><body><div id="root"></div><script>app()</script></body></html>`, rendered)).toBe(true);
    const fullHtml = `<main>${"Plan features and details for teams. ".repeat(20)}</main>`;
    expect(needsScripts(fullHtml, rendered)).toBe(true); // the price is missing from the plain HTML
    expect(needsScripts(`${fullHtml}<p>Pro costs $29 per month.</p>`, rendered)).toBe(false);
    expect(needsScripts(fullHtml, "too short to compare")).toBeNull();
  });

  it("lists structured data types, including @graph and offers, and counts broken blocks", () => {
    const html = `
      <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"Acme"},{"@type":"WebSite"}]}</script>
      <script type='application/ld+json'>[{"@type":["SoftwareApplication"],"offers":{"@type":"Offer","price":"29"}}]</script>
      <script type="application/ld+json">{ not json </script>`;
    expect(structuredData(html)).toEqual({ types: ["Offer", "Organization", "SoftwareApplication", "WebSite"], invalid: 1 });
    expect(structuredData("<p>none</p>")).toEqual({ types: [], invalid: 0 });
  });

  it("the mock report has one of each kind of result, and the summary counts them", () => {
    const r = mockCrawlReport("https://flowops.example.com/");
    expect(crawlSummary(r)).toEqual({ allowed: 8, crawlers: 10, readable: 3, pages: 4, organization: true });
    expect(r.llmsTxt).toBe("missing");
  });

  it("the snapshot checks the site right after reading it", () => {
    expect(STEPS_FOR.snapshot.slice(0, 3)).toEqual(["reading", "crawl", "facts"]);
  });
});

describe("safe requests", () => {
  const keep = { ...crawlDeps };
  const dns: Record<string, string[]> = { "acme.com": ["93.184.216.34"], "www.acme.com": ["93.184.216.34"], "evil.acme.com": ["10.0.0.5"] };
  let calls: string[] = [];
  type Route = { status: number; body?: string; headers?: Record<string, string> };
  let routes: Record<string, Route> = {};
  beforeEach(() => {
    calls = [];
    routes = {};
    crawlDeps.enabled = true;
    crawlDeps.lookup = async (h) => {
      if (!dns[h]) throw new Error("ENOTFOUND");
      return dns[h];
    };
    crawlDeps.fetch = async (url) => {
      calls.push(url);
      const r = routes[url] ?? { status: 404, body: "not found" };
      return new Response(r.body ?? "", { status: r.status, headers: r.headers });
    };
  });
  afterEach(() => Object.assign(crawlDeps, keep));

  it("only reaches the company's own public site", async () => {
    expect(await safeTarget("https://acme.com/robots.txt", "acme.com")).toBe(true);
    expect(await safeTarget("https://www.acme.com/", "acme.com")).toBe(true);
    expect(await safeTarget("https://other.com/", "acme.com")).toBe(false);
    expect(await safeTarget("https://evil.acme.com/", "evil.acme.com")).toBe(false); // resolves to a private address
    expect(await safeTarget("http://127.0.0.1/", "127.0.0.1")).toBe(false);
    expect(await safeTarget("ftp://acme.com/", "acme.com")).toBe(false);
    expect(await safeTarget("https://unknown-host.com/", "unknown-host.com")).toBe(false);
  });

  it("follows same-site redirects but never follows one to another site", async () => {
    routes["https://acme.com/a"] = { status: 301, headers: { location: "/b" } };
    routes["https://acme.com/b"] = { status: 200, body: "<p>ok</p>" };
    routes["https://acme.com/out"] = { status: 302, headers: { location: "https://other.com/x" } };
    expect(await safeGet("https://acme.com/a", "acme.com")).toMatchObject({ status: 200, finalUrl: "https://acme.com/b", redirected: true, text: "<p>ok</p>" });
    const out = await safeGet("https://acme.com/out", "acme.com");
    expect(out).toMatchObject({ redirected: true, finalUrl: "https://other.com/x", text: null });
    expect(calls).not.toContain("https://other.com/x");
  });

  it("checks robots.txt, pages, structured data, the sitemap and llms.txt for one site", async () => {
    const rendered = `${"Forms for teams with logic and payments. ".repeat(20)} Pro costs $29 per month.`;
    routes["https://acme.com/robots.txt"] = { status: 200, body: "User-agent: GPTBot\nDisallow: /\nSitemap: https://acme.com/sm.xml" };
    routes["https://acme.com/"] = { status: 200, body: `<script type="application/ld+json">{"@type":"Organization"}</script><main>${rendered}</main>` };
    routes["https://acme.com/pricing"] = { status: 200, body: `<div id="app"></div>` };
    routes["https://acme.com/blog"] = { status: 200, body: "<p>hi</p>", headers: { "x-robots-tag": "noindex" } };
    routes["https://acme.com/llms.txt"] = { status: 200, body: "<!doctype html><html>404 page</html>" };
    const r = await crawlSite({
      homepage: "https://acme.com/",
      keyPages: ["https://acme.com/pricing", "https://acme.com/blog", "https://other.com/x", "https://acme.com/"],
      rendered: { "https://acme.com/pricing": rendered },
    });
    expect(r).not.toBeNull();
    expect(r!.robots.file).toBe("found");
    expect(r!.robots.crawlers.find((c) => c.token === "GPTBot")?.status).toBe("blocked");
    expect(r!.robots.crawlers.find((c) => c.token === "ClaudeBot")?.status).toBe("allowed");
    expect(r!.pages.map((p) => p.url)).toEqual(["https://acme.com/", "https://acme.com/pricing", "https://acme.com/blog"]); // off-site page left out
    expect(r!.pages[0]).toMatchObject({ reach: "loads", structuredTypes: ["Organization"] });
    expect(r!.pages[1]).toMatchObject({ reach: "loads", needsScripts: true });
    expect(r!.pages[2]).toMatchObject({ noindex: true });
    expect(r!.sitemap).toBe("present"); // named in robots.txt
    expect(r!.llmsTxt).toBe("missing"); // an HTML page isn't an llms.txt file
    expect(calls).not.toContain("https://other.com/x");
  });

  it("a missing robots.txt means everything is allowed; an unreachable site means 'couldn't be checked'", async () => {
    const missing = await crawlSite({ homepage: "https://acme.com/", keyPages: [] });
    expect(missing!.robots.file).toBe("missing");
    expect(missing!.robots.crawlers.every((c) => c.status === "allowed")).toBe(true);
    expect(missing!.pages[0].reach).toBe("error");
    crawlDeps.fetch = async () => {
      throw new Error("network down");
    };
    const down = await crawlSite({ homepage: "https://acme.com/", keyPages: [] });
    expect(down!.robots.file).toBe("unknown");
    expect(down!.pages[0].reach).toBe("unknown");
    expect(down!.sitemap).toBe("unknown");
  });

  it("is off under the test runner unless a test turns it on (no surprise requests)", async () => {
    crawlDeps.enabled = false;
    expect(await crawlSite({ homepage: "https://acme.com/", keyPages: [] })).toBeNull();
    expect(calls).toEqual([]);
  });
});
