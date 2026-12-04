/** Visibility-gap corrections: cited listings (top 5, grouped by website), a specific page to create. */
import { describe, expect, it } from "vitest";
import { citedListings, onSitePage, ownHosts, shortBuyer } from "@/lib/visibility-fix";

const kira = {
  name: "Kira",
  url: "https://kiraops.io",
  category: "manufacturing operations software",
  buyer: "plant managers, operations leaders, and frontline manufacturing teams",
  useCases: ["managing daily huddles and SQDIP boards", "guiding root-cause analysis with AI"],
  competitors: [] as string[],
};
const redirect = (title: string) => ({ url: `https://vertexaisearch.cloud.google.com/grounding-api-redirect/${title}`, title });

describe("citedListings", () => {
  it("groups by website (redirect links by their title), counts once per answer, drops the brand's own site, top 5", () => {
    const runs = [
      { rawCitations: [redirect("g2.com"), redirect("g2.com"), redirect("kiraops.io"), redirect("capterra.com")] },
      { rawCitations: [redirect("g2.com"), { url: "https://www.leanproduction.com/x" }, redirect("a.com"), redirect("b.com")] },
      { rawCitations: [redirect("c.com"), redirect("d.com"), redirect("capterra.com")] },
    ];
    const out = citedListings(runs, ownHosts(kira, [{ sourceUrl: "https://kiraops.io/about" }]));
    expect(out).toHaveLength(5);
    expect(out[0]).toMatchObject({ domain: "capterra.com", answers: 2 });
    expect(out[1]).toMatchObject({ domain: "g2.com", answers: 2 });
    expect(out.map((l) => l.domain)).not.toContain("kiraops.io");
  });
});

describe("onSitePage", () => {
  it("names a specific page instead of 'a page that answers this buyer question'", () => {
    expect(shortBuyer(kira.buyer)).toBe("plant managers");
    expect(onSitePage("pf-d-best", kira)).toBe("A “Kira for plant managers” page that answers this question");
    expect(onSitePage("uc-d-usecase", kira)).toBe("A “Kira for managing daily huddles and SQDIP boards” page that answers this question");
    expect(onSitePage("cmp-d-alternatives", kira)).toBe("A page comparing Kira with other manufacturing operations software tools");
    expect(onSitePage("cmp-d-alternatives", { ...kira, competitors: ["fabriq"] })).toBe("A “Kira vs fabriq” comparison page");
    expect(onSitePage("int-d-best", kira)).toMatch(/integrations/);
  });
});
