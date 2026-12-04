/** Part 2 (display only): the overview table's single most important finding, and the sample's combined summary. */
import { describe, expect, it } from "vitest";
import { OVERVIEW_ORDER, overviewRows, topFinding } from "@/lib/overview";
import { loadSample } from "@/lib/sample-registry";
import { BANNED_SUMMARY_WORDS, buildSampleSummary } from "@/lib/summary";

describe("overview table", () => {
  it("shows one finding per answer: inaccuracy > brand confusion > visibility gap > coverage gap > unverifiable > accurate", () => {
    expect(OVERVIEW_ORDER).toEqual(["inaccurate", "brand_confusion", "visibility_gap", "coverage_gap", "unverifiable", "accurate"]);
    const f = (kind: never) => ({ kind, potential: true });
    expect(topFinding([f("accurate" as never), f("unverifiable" as never), f("coverage_gap" as never)])?.kind).toBe("coverage_gap");
    expect(topFinding([f("coverage_gap" as never), f("brand_confusion" as never)])?.kind).toBe("brand_confusion");
    expect(topFinding([f("brand_confusion" as never), f("inaccurate" as never)])?.kind).toBe("inaccurate");
    expect(topFinding([f("visibility_gap" as never), f("unverifiable" as never)])?.kind).toBe("visibility_gap");
    expect(topFinding([])).toBeNull();
  });

  it("the Tally sample: one column per assistant, mentions on discovery questions only", () => {
    const found = loadSample("tally");
    if (!found?.ok) throw new Error("tally sample didn't load");
    const rows = overviewRows(
      found.report.assistants.map((a) => ({ key: a.assistant, results: a.results })),
      "Tally",
    );
    expect(rows.map((r) => r.id)).toEqual(["q1", "q2", "q3", "q4", "q5"]);
    expect(Object.keys(rows[0].cells)).toEqual(["gemini", "chatgpt", "claude"]);
    expect(rows.slice(0, 3).every((r) => Object.values(r.cells).every((c) => c.mentioned === true))).toBe(true);
    expect(rows.slice(3).every((r) => Object.values(r.cells).every((c) => c.mentioned === null))).toBe(true);
    expect(rows[3].cells.claude.top?.kind).toBe("inaccurate");
    expect(rows[4].cells.gemini.top?.kind).toBe("brand_confusion");
  });

  it("a discovery answer that doesn't mention the brand shows the visibility gap badge, never 'No findings'", () => {
    const found = loadSample("tally");
    if (!found?.ok) throw new Error("tally sample didn't load");
    const results = found.report.assistants[0].results;
    const rows = overviewRows([{ key: "g", results: { ...results, answers: results.answers.map((a) => ({ ...a, findings: [] })) } }], "Kira");
    expect(rows[0].cells.g.mentioned).toBe(false);
    expect(rows[0].cells.g.top?.kind).toBe("visibility_gap");
    expect(rows[3].cells.g.top).toBeNull();
  });
});

describe("the sample's combined summary", () => {
  it("compares the assistants by counts, in plain words", () => {
    const found = loadSample("tally");
    if (!found?.ok) throw new Error("tally sample didn't load");
    const { sentences } = buildSampleSummary(
      found.report.assistants.map((a) => ({ label: a.label, results: a.results })),
      "Tally",
    );
    expect(sentences[0]).toBe("Gemini, ChatGPT and Claude all named Tally in 3 of 3 answers to questions that don't name it.");
    expect(sentences[1]).toMatch(/^Gemini and ChatGPT matched every checked fact\. Claude made 2 claims that may conflict with Tally's website\.$/);
    expect(sentences[2]).toBe("Gemini described TallyPrime in its answer about “What are the main features of Tally?”.");
    expect(sentences.length).toBeLessThanOrEqual(3);
    for (const s of sentences) expect(s).not.toMatch(BANNED_SUMMARY_WORDS);
  });
});
