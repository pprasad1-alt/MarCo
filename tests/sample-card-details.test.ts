/** Card details on the Tally sample: plain priority line, no repeated "Citation evidence unavailable". */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SampleActionCards } from "@/components/marco/sample-action-cards";
import { isNonClaim } from "@/lib/classify";
import { buildSampleActionCards, sampleActionsMarkdown } from "@/lib/sample-actions";
import { loadSample } from "@/lib/sample-registry";

function sample() {
  const found = loadSample("tally");
  if (!found?.ok) throw new Error("tally sample didn't load");
  const built = buildSampleActionCards(found.report);
  if (!built) throw new Error("cards not built");
  return { report: found.report, built };
}

const cardHtml = (html: string, id: string) => html.slice(html.indexOf(`id="${id}"`), html.indexOf("</article>", html.indexOf(`id="${id}"`)));

describe("Tally sample card details", () => {
  it("Priority shows relevance and impact only, with no evidence level", () => {
    const { built } = sample();
    const html = renderToStaticMarkup(createElement(SampleActionCards, { brandName: "Tally", cards: built }));
    expect(html).toContain("Buyer relevance");
    expect(html).not.toMatch(/, evidence (low|medium|high)/i);
    expect(sampleActionsMarkdown("Tally", built)).not.toMatch(/evidence (low|medium|high)/);
  });

  it("shows the second Claude pricing issue as its own AI said line, and keeps 'Citation evidence unavailable' for a separate run", () => {
    const { built } = sample();
    const html = renderToStaticMarkup(createElement(SampleActionCards, { brandName: "Tally", cards: built }));
    const plan = cardHtml(html, "fix-plan-features");
    expect(plan).toContain("Claude said");
    expect(plan).toContain("$149 per month");
    expect(plan).not.toContain("Citation evidence unavailable");
    expect(cardHtml(html, "fix-tally-ai")).toContain("Citation evidence unavailable");
  });

  it("no assistant's findings show a non-claim", () => {
    const { report } = sample();
    for (const a of report.assistants)
      for (const v of a.results.answers) for (const f of v.findings) expect(isNonClaim(f.quote), `${a.label}: ${f.quote}`).toBe(false);
  });
});
