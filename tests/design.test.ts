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

  it("every finding type has a tinted surface, an edge colour and a dot, alongside its icon and text label", () => {
    for (const k of FINDING_KINDS) {
      const s = FINDING_STYLES[k];
      expect(s.surface).toMatch(/^bg-\w+-50/);
      expect(s.edge).toMatch(/^border-l-\w+-500$/);
      expect(s.dot).toMatch(/^bg-\w+-500$/);
      expect(s.iconTone).toMatch(/^text-\w+-600$/);
      expect(s.label.length).toBeGreaterThan(0);
    }
    expect(FINDING_STYLES.inaccurate.surface).toContain("rose-50");
    expect(FINDING_STYLES.brand_confusion.surface).toContain("orange-50");
    expect(FINDING_STYLES.coverage_gap.surface).toContain("violet-50");
    expect(FINDING_STYLES.unverifiable.surface).toContain("amber-50");
    expect(FINDING_STYLES.accurate.surface).toContain("emerald-50");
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
