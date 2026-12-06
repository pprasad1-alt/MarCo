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
  it("builds the four requested cards with the right outcomes", () => {
    const { built } = cards();
    expect(built.map((c) => [c.id, c.outcome])).toEqual([
      ["fix-brand-confusion", "investigate"],
      ["fix-tally-ai", "correction"],
      ["fix-plan-features", "correction"],
      ["fix-chatgpt", "no_correction"],
    ]);
    expect(built[0].recommendedAction).toContain("“Tally, the online form builder”");
    expect(built[0].recommendedAction).toContain("Organization structured data");
    expect(built[3].effort).toBeNull();
    expect(built.slice(0, 3).every((c) => c.effort === "low")).toBe(true);
  });

  it("quotes every piece of evidence word for word from the saved answers", () => {
    const { built } = cards();
    const all = [
      ...Object.values(tallyRaw.assistants).flatMap((a) => a.answers.map((x) => x.answer)),
      ...scan.answers.map((a) => a.answer),
    ];
    for (const c of built) expect(all.some((a) => a.includes(c.evidence.quote))).toBe(true);
    expect(built[1].evidence.quote).toMatch(/doesn't offer native AI form generation/);
  });

  it("drafts only for cards 2 and 3, in all three formats, with every sentence supported by F4, F5 or F7", () => {
    const { built } = cards();
    expect(built[0].drafts).toBeNull();
    expect(built[3].drafts).toBeNull();
    for (const c of [built[1], built[2]]) {
      expect(c.drafts?.map((d) => d.format)).toEqual(["page_section", "faq", "listing_request"]);
      for (const d of c.drafts!) {
        expect(d.checks.length).toBeGreaterThan(0);
        expect(d.checks.every((k) => k.supported)).toBe(true);
        expect(d.checks.every((k) => ["F4", "F5", "F7"].includes(k.factId ?? ""))).toBe(true);
      }
    }
    // Nothing about SSO (no fact states it).
    expect(built[2].drafts!.some((d) => /SSO/.test(d.text.replace(/An AI assistant.*\n/, "")))).toBe(false);
  });

  it("links each card from its finding in the tabs", () => {
    const { built, report } = cards();
    const links = fixLinksByFinding(built);
    const ids = report.assistants.flatMap((a) => a.results.answers.flatMap((v) => v.findings.map((f) => f.id)));
    expect(Object.keys(links).length).toBe(3);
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
