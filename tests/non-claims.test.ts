/** Lines that aren't claims are never counted or shown as "Couldn't check". */
import { describe, expect, it } from "vitest";
import { isNonClaim } from "@/lib/classify";
import { loadSample } from "@/lib/sample-registry";

describe("non-claims", () => {
  it("skips short bare list items, website names and 'Everything in Pro' lines", () => {
    for (const t of ["- Custom thank-you pages", "- Advanced customization", "- Everything in Pro", "Website: tally.so", "Official website: Tally.so", "Everything in Pro", "1. Custom domains", "- Unlimited forms", "- Custom CSS"])
      expect(isNonClaim(t), t).toBe(true);
  });

  it("keeps real claims, including short sentences that aren't list items and list items of 5+ words", () => {
    for (const t of ["No coding required.", "- Business: Customer feedback, lead generation, client onboarding.", "Password protection and two-factor authentication are available even on free plans.", "Tally's website is easy to use.", "- Pro: $25/month, or $240/year", "- 30-day version history"])
      expect(isNonClaim(t), t).toBe(false);
  });

  it("the Tally sample no longer counts them", () => {
    const found = loadSample("tally");
    if (!found?.ok) throw new Error("tally sample didn't load");
    const quotes = found.report.assistants.flatMap((a) => a.results.answers.flatMap((v) => v.findings.map((f) => f.quote)));
    for (const q of ["Website: tally.so", "- Custom thank-you pages", "- Advanced customization", "- Everything in Pro", "Official website: Tally.so"]) expect(quotes, q).not.toContain(q);
    const chatgpt = found.report.assistants[1].results.plain.facts;
    expect(chatgpt).toMatchObject({ matched: 40, checked: 40, couldntCheck: 12 });
  });
});
