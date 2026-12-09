import { describe, expect, it } from "vitest";
import tallyRaw from "@/fixtures/samples/tally.json";
import scan from "@/fixtures/samples/tally-scan-answers.json";
import { loadSample } from "@/lib/sample-registry";
import { SAMPLE_ACTIONS_LABEL, buildSampleActionCards, fixLinksByFinding, sampleActionsMarkdown } from "@/lib/sample-actions";

function cards() {
  const found = loadSample("tally");
  if (!found || !found.ok) throw new Error("Tally sample missing");
  const built = buildSampleActionCards(found.report);
  if (!built) throw new Error("cards not built");
  return { built, report: found.report };
}

describe("Tally sample: What to fix (no AI calls)", () => {
  it("builds the four requested cards: Fix now, then Look into, then Nothing to fix, highest priority first in each group", () => {
    const { built } = cards();
    expect(built.map((c) => [c.id, c.outcome])).toEqual([
      ["fix-plan-features", "correction"],
      ["fix-tally-ai", "correction"],
      ["fix-brand-confusion", "investigate"],
      ["fix-chatgpt", "no_correction"],
    ]);
    // Business plan (relevance 3 + impact 3) before Tally AI (2 + 2).
    expect(built[0].priority!.relevance + built[0].priority!.impact).toBeGreaterThan(built[1].priority!.relevance + built[1].priority!.impact);
    // The website already says it: the card doesn't contradict itself by asking for new wording.
    expect(built[2].contentCheck.result).toBe("stated_clearly");
    expect(built[2].recommendedAction).toBe(
      "Tally's website already says this. Next step: check the sources AI used and add Organization structured data so AI can tell Tally from TallyPrime.",
    );
    expect(built[2].recommendedAction).not.toMatch(/make it explicit|homepage/i);
    expect(built[3].effort).toBeNull();
    expect(built.slice(0, 3).every((c) => c.effort === "low")).toBe(true);
  });

  it("the Tally AI card is Gemini and Claude leaving out Tally AI, with the scan's claim as evidence from a separate run", () => {
    const { built } = cards();
    const c = built[1];
    expect(c.title).toBe("Gemini and Claude didn't mention Tally AI");
    // An omission quotes nothing: the question and what was left out.
    expect(c.points.map((p) => p.ai.type)).toEqual(["omission"]);
    expect(fixLinksByFinding(built)["claude-q5-g1"].title).toBe(c.title);
    expect(c.kind).toBe("coverage_gap");
    expect(c.outcome).toBe("correction");
    expect(c.destination).toBe("Features page (tally.so/features), the Tally AI section");
    expect(c.findingIds).toEqual(["gemini-q5-g1", "claude-q5-g1"]);
    expect(c.supportingEvidence?.label).toMatch(/separate run/);
    expect(c.supportingEvidence?.quote).toMatch(/doesn't offer native AI form generation/);
  });

  it("finding ids are unique, so a link points to one finding", () => {
    const { report } = cards();
    const ids = report.assistants.flatMap((a) => a.results.answers.flatMap((v) => v.findings.map((f) => f.id)));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("each card's badge matches the finding it links from", () => {
    const { built, report } = cards();
    const all = report.assistants.flatMap((a) => a.results.answers.flatMap((v) => v.findings));
    for (const c of built) {
      for (const id of c.findingIds) {
        const kind = all.find((f) => f.id === id)?.kind;
        // Card 3 covers an inaccurate claim and, in the same answer, a partly accurate one: it shows the stronger badge.
        expect(kind === c.kind || (c.kind === "inaccurate" && kind === "partly_accurate"), `${c.id} ${id} ${kind}`).toBe(true);
      }
    }
  });

  it("drafts only for cards 2 and 3, hand-written, every claim linked to a fact and passing the claim checks", () => {
    const { built } = cards();
    expect(built[2].drafts).toBeNull();
    expect(built[3].drafts).toBeNull();
    // The exact texts are checked in tests/draft-structure.test.ts.
    for (const d of built[0].drafts!) expect(d.text, d.format).toContain("Business costs $89/month, or $890/year");
    for (const c of [built[0], built[1]]) {
      expect(c.drafts?.map((d) => d.format)).toEqual(["page_section", "faq", "listing_request"]);
      for (const d of c.drafts!) {
        expect(d.checks.length).toBeGreaterThan(0);
        expect(d.checks.every((k) => k.supported), `${c.id} ${d.format}`).toBe(true);
        for (const k of d.checks) {
          const linked = c.facts.filter((f) => (k.factIds ?? [k.factId]).includes(f.id));
          expect(linked.length, k.claimText).toBeGreaterThan(0);
          const fact = { value: linked.map((f) => f.value).join(" ") };
          // A linked sentence says nothing the fact doesn't: its content words all appear in the fact.
          const allowed = new Set(["with", "also", "existing", "costs", "tally", "lets", "describe", "want", "will", "then", "come", "comes", "part", "removal", "free", "it's", "they're", "builds", "generates", "edits", "fixes", "plain-language", "instructions", "form", "from", "data"]);
          const words = k.claimText.toLowerCase().match(/[a-z0-9'’-]+/g) ?? [];
          for (const w of words) if (w.length >= 4 && !allowed.has(w)) expect(fact!.value.toLowerCase(), `${w} in “${k.claimText}”`).toContain(w.replace(/[.,]$/, "").replace(/s$/, ""));
        }
      }
    }
    // Nothing about SSO (no fact states it), outside the quoted AI words.
    expect(built[0].drafts!.some((d) => /SSO/.test(d.text.replace(/An AI assistant.*\n/, "")))).toBe(false);
  });

  it("the Business plan card covers both Claude pricing issues, and every top finding links to a card", () => {
    const { built, report } = cards();
    expect(built[0].findingIds).toEqual(["claude-q4-c3", "claude-q4-c1"]);
    expect(built[0].points.map((p) => p.problem)).toEqual([
      "Claude put Pro features in the Business plan.",
      "Claude gave three different Business prices. Only $89 is right.",
    ]);
    expect(built[0].reason).toBe("A buyer comparing plans may think they need Business, at about 3 times the price of Pro.");
    const links = fixLinksByFinding(built);
    for (const a of report.assistants) for (const f of a.results.topFindings) expect(links[f.id], `${a.assistant} ${f.id}`).toBeDefined();
  });

  it("ChatGPT: every claim we could check matched tally.so (40 of 40)", () => {
    const { built } = cards();
    expect(built[3].points).toEqual([]);
    expect(built[3].observedIssue).toBe("Every claim we could check matched tally.so (40 of 40). Nothing to fix.");
  });

  it("is worded in the third person: Tally and Tally's website, never you or your", () => {
    const { built } = cards();
    for (const c of built) {
      const text = [c.title, c.observedIssue, c.contentCheck.label, c.contentCheck.note, c.recommendedAction, c.reason, ...c.points.map((p) => p.problem)].join(" ");
      // Quoted words (from tally.so or an AI answer) stay as they were written.
      expect(text.replace(/“[^”]*”/g, ""), c.id).not.toMatch(/\b(you|your)\b/i);
    }
  });

  it("shows no fact codes and never says verified", () => {
    const { built } = cards();
    const text = JSON.stringify(built.map(({ facts: _f, drafts, ...rest }) => ({ ...rest, drafts: drafts?.map((d) => d.text) })));
    expect(text).not.toMatch(/\bF\d+\b|\bfact f\d+/i);
    expect(text).not.toMatch(/verified/i);
    expect(sampleActionsMarkdown("Tally", built)).not.toMatch(/\bF\d+\b|fact f\d+|verified/i);
  });

  it("links each card from its finding in the tabs", () => {
    const { built, report } = cards();
    const links = fixLinksByFinding(built);
    const ids = report.assistants.flatMap((a) => a.results.answers.flatMap((v) => v.findings.map((f) => f.id)));
    expect(Object.keys(links).length).toBe(5);
    for (const id of Object.keys(links)) expect(ids).toContain(id);
    expect(built[3].tabLinks).toEqual(["chatgpt"]);
  });

  it("exports Markdown with the sample label and no publish wording beyond read-only", () => {
    const { built } = cards();
    const text = sampleActionsMarkdown("Tally", built);
    expect(text).toContain(SAMPLE_ACTIONS_LABEL.replace(/\./g, "."));
    expect(text).toContain("Read-only");
    expect(text).toContain("Listing correction request");
  });

  it("is only built for the Tally sample", () => {
    const flow = loadSample("tallyleaf-example");
    if (flow?.ok) expect(buildSampleActionCards(flow.report)).toBeNull();
  });
});
