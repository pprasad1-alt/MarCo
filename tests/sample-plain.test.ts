/**
 * Tally sample: every finding answers what AI said, what the website says and the problem, in that
 * order, with nothing invented (quotes word for word, website lines inside one fact, numbers checked).
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlainFindingCard } from "@/components/marco/plain-finding";
import { SampleActionCards } from "@/components/marco/sample-action-cards";
import { factSourceLabel } from "@/lib/findings";
import { buildSampleActionCards, plainFindingsById, sampleSummaryLines, SAMPLE_ACTIONS_LABEL } from "@/lib/sample-actions";
import { loadSample } from "@/lib/sample-registry";

function sample() {
  const found = loadSample("tally");
  if (!found?.ok) throw new Error("tally sample didn't load");
  const built = buildSampleActionCards(found.report);
  if (!built) throw new Error("cards not built");
  return { report: found.report, built, plain: plainFindingsById(built) };
}

const dollars = (t: string) => t.match(/\$\d[\d,]*/g) ?? [];

describe("Tally sample: plain findings", () => {
  it("every top finding has a plain version linked to its card", () => {
    const { report, plain, built } = sample();
    for (const a of report.assistants)
      for (const f of a.results.topFindings) {
        expect(plain[f.id], f.id).toBeDefined();
        expect(built.some((c) => `#${c.id}` === plain[f.id].href && c.findingIds.includes(f.id))).toBe(true);
      }
  });

  it("quotes are the finding's exact words, one sentence, from the saved answer", () => {
    const { report, built } = sample();
    const findings = report.assistants.flatMap((a) => a.results.answers.flatMap((v) => v.findings.map((f) => ({ f, answer: v.run.answer ?? "" }))));
    for (const p of built.flatMap((c) => [...c.points, ...c.findingPoints])) {
      if (p.ai.type !== "quote") continue;
      const hit = findings.find((x) => x.f.id === p.findingId)!;
      expect(p.ai.quote).toBe(hit.f.quote);
      expect(hit.answer).toContain(p.ai.quote);
      // One sentence: no sentence end followed by another sentence inside the quote.
      expect(p.ai.quote.replace(/\s*\[[^\]]+\]$/, ""), p.problem).not.toMatch(/[.!?]\s+[A-Z]/);
    }
  });

  it("an omission quotes nothing: it shows the question and what the answer left out", () => {
    const { built } = sample();
    const gaps = built.flatMap((c) => [...c.points, ...c.findingPoints]).filter((p) => p.kind === "coverage_gap");
    expect(gaps.length).toBeGreaterThan(0);
    for (const p of gaps) {
      expect(p.ai.type).toBe("omission");
      if (p.ai.type === "omission") expect(p.ai.missing).toBe("Tally AI");
    }
  });

  it("the website line is one short fact from its own page, never a whole feature list", () => {
    const { built } = sample();
    for (const c of built)
      for (const p of [...c.points, ...c.findingPoints]) {
        if (!p.website) throw new Error(`${c.id}: no website line`);
        const website = p.website;
        const fact = c.facts.find((f) => f.sourceUrl === website.href && website.text.split(/\W+/).filter((w) => w.length >= 4).every((w) => f.value.includes(w)));
        expect(fact, `${c.id}: ${website.text}`).toBeDefined();
        expect(website.page).toBe(factSourceLabel(fact!.sourceUrl));
        expect(website.text.length).toBeLessThanOrEqual(80);
        for (const d of dollars(website.text)) expect(fact!.value).toContain(d);
      }
  });

  it("problems are one plain sentence (or two short ones) whose prices come from the quote", () => {
    const { built } = sample();
    for (const p of built.flatMap((c) => [...c.points, ...c.findingPoints])) {
      expect(p.problem.split(/(?<=\.)\s+/).length, p.problem).toBeLessThanOrEqual(2);
      expect(p.problem).not.toMatch(/\b(you|your)\b/i);
      for (const d of dollars(p.problem)) expect(p.ai.type === "quote" ? p.ai.quote : "", `${d} in ${p.problem}`).toContain(d);
    }
    const price = built[0].points[1];
    expect(price.problem).toBe("Claude gave three different Business prices. Only $89 is right.");
    expect(dollars(price.ai.type === "quote" ? price.ai.quote : "")).toEqual(["$89", "$149", "$74"]);
  });

  it("the summary is one finding per line, highest priority first, no 'partly'", () => {
    const { report, built } = sample();
    expect(sampleSummaryLines(report, built)).toEqual([
      "All three AI assistants recommended Tally when buyers didn't name it.",
      "Claude got the Business plan wrong (features and price).",
      "Gemini mixed Tally up with TallyPrime, a different company.",
      "Gemini and Claude didn't mention Tally AI.",
    ]);
  });

  it("the section label is the short one", () => {
    expect(SAMPLE_ACTIONS_LABEL).toBe("Sample: facts come from tally.so and aren't confirmed by Tally yet.");
  });
});

describe("Tally sample: what the cards show", () => {
  it("a top finding: bold problem, AI said, website says, See the fix; no generic why-it-matters", () => {
    const { plain } = sample();
    const html = renderToStaticMarkup(createElement(PlainFindingCard, { point: plain["claude-q4-c3"].point, fixHref: plain["claude-q4-c3"].href }));
    const order = ["Claude put Pro features in the Business plan.", "Claude said", "Your website says", "See the fix", "Details"].map((t) => html.indexOf(t));
    for (const i of order) expect(i).toBeGreaterThan(-1);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).not.toContain("Why it matters");
    expect(html).toContain('href="#fix-plan-features"');
  });

  it("a What to fix card: the fix, one buyer sentence, the draft open with ticks, details folded", () => {
    const { built } = sample();
    const html = renderToStaticMarkup(createElement(SampleActionCards, { brandName: "Tally", cards: built }));
    const card = html.slice(html.indexOf('id="fix-plan-features"'), html.indexOf("</article>", html.indexOf('id="fix-plan-features"')));
    expect(card).toContain("The fix:");
    expect(card).toContain("Why it matters:");
    expect(card).not.toContain("Why this matters and evidence");
    expect(card).toMatch(/<details open=""[^>]*>[^]*?Draft/);
    // Every format is rendered (one is shown at a time): one tick per linked sentence in each.
    expect(card.match(/aria-label="Linked to a fact"/g)?.length).toBe(built[0].drafts!.reduce((n, d) => n + d.checks.length, 0));
    expect(card).toContain("Show where each sentence comes from");
    expect(card).toContain("More details");
    // Each source fact once in the page-section draft's source list, not once per sentence.
    const list = card.slice(card.indexOf("Show where each sentence comes from"));
    // Shown as link text once per fact in each of the 3 formats: 3 facts x 3 formats.
    expect(list.split(">tally.so/features</a>").length - 1).toBe(built[0].facts.length * built[0].drafts!.length);
  });
});
