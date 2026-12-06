/** The scorecard as four plain questions: counts only, third person, Couldn't check only in tips, never N/A when facts exist. */
import { describe, expect, it } from "vitest";
import { loadSample } from "@/lib/sample-registry";
import { scorecardQuestions } from "@/lib/scorecard-questions";
import type { PlainScorecard } from "@/lib/scorecard";

function tally() {
  const found = loadSample("tally");
  if (!found?.ok) throw new Error("tally sample didn't load");
  return found.report;
}

describe("plain scorecard", () => {
  it("asks the four questions, in the third person", () => {
    const qs = scorecardQuestions(tally().assistants[1].results.plain, "Tally");
    expect(qs.map((q) => q.question)).toEqual([
      "Does AI recommend Tally when buyers don't name it?",
      "Does AI get Tally's facts right?",
      "Does AI leave out anything important?",
      "Does AI use Tally's website as a source?",
    ]);
    for (const q of qs) expect(`${q.question} ${q.answer} ${q.detail ?? ""} ${q.tip}`).not.toMatch(/\byou(r)?\b/i);
  });

  it("ChatGPT: every claim we could check matched tally.so, 40 of 40", () => {
    const facts = scorecardQuestions(tally().assistants[1].results.plain, "Tally")[1];
    expect(facts.value).toBe("40 of 40");
    expect(facts.answer).toBe("40 of 40 claims match tally.so.");
  });

  it("Couldn't check appears only in the tip; 'verified' only after confirmation", () => {
    for (const a of tally().assistants) {
      for (const q of scorecardQuestions(a.results.plain, "Tally")) {
        expect(`${q.value} ${q.answer} ${q.detail ?? ""}`).not.toMatch(/couldn.t check|unverifiable|N\/A/i);
        expect(`${q.answer} ${q.tip}`).not.toMatch(/verified/i);
      }
    }
    const confirmed: PlainScorecard = { ...tally().assistants[0].results.plain };
    confirmed.facts = { ...confirmed.facts, confirmed: true };
    const q = scorecardQuestions(confirmed, "Tally")[1];
    expect(q.answer).toMatch(/Tally's confirmed facts/);
    expect(q.tip).toMatch(/^Verified/);
  });

  it("never shows N/A when facts exist, and counts partly accurate and inaccurate apart", () => {
    const claude = scorecardQuestions(tally().assistants[2].results.plain, "Tally")[1];
    expect(claude.value).toBe("24 of 26");
    expect(claude.detail).toBe("1 inaccurate · 1 partly accurate");
    const none: PlainScorecard = { ...tally().assistants[0].results.plain };
    none.facts = { matched: 0, partly: 0, wrong: 0, checked: 0, couldntCheck: 3, confirmed: false, factsExist: true };
    const q = scorecardQuestions(none, "Tally")[1];
    expect(q.value).not.toMatch(/N\/A/);
    expect(q.answer).toBe("No claim could be matched to a fact on tally.so yet.");
  });

  it("the website-as-source question is one measure, split by question type in the tip", () => {
    const q = scorecardQuestions(tally().assistants[1].results.plain, "Tally")[3];
    expect(q.value).toBe("4 of 5");
    expect(q.tip).toMatch(/Questions that don't name Tally: 2 of 3\. Questions about Tally: 2 of 2\./);
  });
});

describe("Couldn't check stays out of summaries", () => {
  it("no summary sentence mentions claims that couldn't be checked", async () => {
    const { buildSummary, buildSampleSummary } = await import("@/lib/summary");
    const report = tally();
    const all = [
      ...buildSampleSummary(report.assistants.map((a) => ({ label: a.label, results: a.results })), "Tally").sentences,
      ...report.assistants.flatMap((a) => buildSummary(a.results, { assistant: a.label, confirmed: false, company: "Tally" }).sentences),
    ];
    for (const s of all) expect(s).not.toMatch(/couldn.t (be )?check|unverifiable/i);
  });
});

describe("Couldn't check stays out of top findings", () => {
  it("top findings never show a claim that couldn't be checked, unless its numbers need a person's check", () => {
    for (const a of tally().assistants) for (const f of a.results.topFindings) expect(f.kind === "unverifiable" && !f.needsVerification, f.id).toBe(false);
  });
});

describe("left out, in words", () => {
  it("answers Yes or No with the count in words, and no percentage", () => {
    const [gemini, chatgpt] = tally().assistants.map((a) => scorecardQuestions(a.results.plain, "Tally")[2]);
    expect(gemini).toMatchObject({ value: "Yes", rate: null, answer: "In 1 of 2 answers about Tally, AI left out a relevant fact." });
    expect(chatgpt).toMatchObject({ value: "No", rate: null });
  });
});
