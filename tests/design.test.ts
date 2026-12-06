import { describe, expect, it } from "vitest";
import { looksLikeEmail } from "@/components/marco/pricing-plans";
import { FINDING_STYLES } from "@/lib/findings";
import { metricTone } from "@/lib/metric-tone";
import { siteUrl } from "@/lib/site";
import { FINDING_KINDS } from "@/lib/types";

describe("design helpers (display only)", () => {
  it("'Join the waitlist' turns on only for an email that looks complete", () => {
    for (const bad of ["", "  ", "a", "a@", "a@b", "a@b.", "@b.co", "a b@c.co"]) expect(looksLikeEmail(bad), bad).toBe(false);
    for (const ok of ["a@b.co", " founder@company.com ", "x.y+z@sub.example.org"]) expect(looksLikeEmail(ok), ok).toBe(true);
  });

  it("finding cards are white with a thin coloured edge; badges are soft, with plain labels", () => {
    for (const k of FINDING_KINDS) {
      const s = FINDING_STYLES[k];
      expect(s.surface).toBe("bg-white border-slate-200");
      expect(s.edge).toMatch(/^border-l-\w+-[45]00$/);
      expect(s.className).toMatch(/^bg-(\w+)-50 text-\1-[78]00 border-\1-600\/20$/);
      expect(s.label).toBe(s.potentialLabel);
      expect(s.label).not.toMatch(/potential/i);
    }
    expect(FINDING_STYLES.partly_accurate.label).toBe("Partly accurate");
    expect(FINDING_STYLES.unverifiable.label).toBe("Couldn't check");
    expect(FINDING_STYLES.coverage_gap.label).toBe("Left something out");
    expect(FINDING_STYLES.visibility_gap.label).toBe("Not mentioned");
    expect(FINDING_STYLES.brand_confusion.label).toBe("Mixed up with another brand");
  });

  it("stat tile edges follow the result, and nothing measured is neutral", () => {
    expect(metricTone("unaided-mention", 3, 3)).toBe("accurate");
    expect(metricTone("unaided-mention", 1, 3)).toBe("visibility_gap");
    expect(metricTone("verified-accuracy", 0, 0)).toBe("neutral");
    expect(metricTone("verified-accuracy", 2, 3)).toBe("inaccurate");
    expect(metricTone("unsupported-claims", 0, 5)).toBe("accurate");
    expect(metricTone("unsupported-claims", 1, 5)).toBe("unverifiable");
    expect(metricTone("coverage-gaps", 1, 2)).toBe("coverage_gap");
    // No citations is "citation evidence unavailable", never a problem colour.
    expect(metricTone("citations-fact", 0, 2)).toBe("neutral");
  });

  it("Open Graph and the sitemap use the production address, never a preview deployment's", () => {
    const keep = { ...process.env };
    try {
      delete process.env.NEXT_PUBLIC_SITE_URL;
      process.env.VERCEL_URL = "marco-git-branch-preview.vercel.app";
      process.env.VERCEL_PROJECT_PRODUCTION_URL = "marco-ai-project.vercel.app";
      expect(siteUrl()).toBe("https://marco-ai-project.vercel.app");
      delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
      expect(siteUrl()).toBe("https://marco-ai-project.vercel.app");
    } finally {
      process.env = keep;
    }
  });
});

describe("print", () => {
  it("prints every assistant tab and opens collapsed sections, whichever way printing starts", async () => {
    const { readFileSync } = await import("node:fs");
    const sample = readFileSync("app/sample/[slug]/page.tsx", "utf8");
    expect(sample).toMatch(/<TabsContent[^>]*forceMount[^>]*print:data-\[state=inactive\]:block/);
    expect(readFileSync("app/layout.tsx", "utf8")).toContain("<PrintExpand />");
    expect(readFileSync("components/marco/print-expand.tsx", "utf8")).toMatch(/details:not\(\[open\]\)[\s\S]*beforeprint/);
  });
});

describe("short printout", () => {
  it("no forced page breaks; only cards stay whole; each check list prints a one-line summary of matched or unchecked claims", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync("app/globals.css", "utf8");
    const sample = readFileSync("app/sample/[slug]/page.tsx", "utf8");
    expect(sample).not.toMatch(/break-before-page/);
    expect(css).not.toMatch(/break-before:\s*page|page-break-before/);
    expect(css).toMatch(/article \{\s*break-inside: avoid;\s*\}/);
    const answers = readFileSync("components/marco/answers-list.tsx", "utf8");
    expect(answers).toMatch(/more \{quiet === 1 \? "claim" : "claims"\} matched/);
  });
});
