import { describe, expect, it } from "vitest";
import template from "@/fixtures/samples/TEMPLATE.json";
import templateAnalysis from "@/fixtures/samples/template.analysis.json";
import { featuredSampleSlug, loadSample } from "@/lib/sample-registry";
import { ASSISTANTS, ManualSample, SampleAnalysis, buildSampleReport, exactSpan } from "@/lib/samples";

const sample = ManualSample.parse(template);
const analysis = SampleAnalysis.parse(templateAnalysis);

describe("manually collected sample reports", () => {
  it("the template is valid and is never the featured sample", () => {
    expect(sample.isExample).toBe(true);
    expect(sample.questions).toHaveLength(5);
    // The fictional template is never featured; the real Tally sample is.
    expect(featuredSampleSlug()).toBe("tally");
    const found = loadSample("template");
    expect(found?.ok).toBe(true);
  });

  it("every quote shown matches the answer text in the file word for word", () => {
    const report = buildSampleReport(sample, analysis);
    let quotes = 0;
    for (const a of report.assistants) {
      const fileAnswers = sample.assistants[a.assistant].answers;
      for (const view of a.results.answers) {
        const original = fileAnswers.find((x) => x.questionId === view.prompt.id)!.answer;
        // The answer itself is shown unchanged.
        expect(view.run.answer).toBe(original);
        for (const f of view.findings) {
          expect(original.includes(f.quote), `${a.assistant} ${view.prompt.id}: ${f.quote}`).toBe(true);
          quotes += 1;
        }
      }
      for (const f of a.results.topFindings) {
        expect(fileAnswers.some((x) => x.answer.includes(f.quote))).toBe(true);
      }
    }
    expect(quotes).toBeGreaterThan(5);
  });

  it("keeps each assistant separate, with its own scorecard", () => {
    const report = buildSampleReport(sample, analysis);
    expect(report.assistants.map((a) => a.assistant)).toEqual(["gemini", "chatgpt", "claude"]);
    const mention = (i: number) => report.assistants[i].results.scorecard.find((m) => m.id === "unaided-mention")!;
    // Gemini named Tallyleaf in 2 of 3 discovery answers, ChatGPT in 1, Claude in none.
    expect([mention(0).count, mention(1).count, mention(2).count]).toEqual([2, 1, 0]);
    expect(mention(0).total).toBe(3);
  });

  it("findings stay potential unless they rely on a fact the company confirmed", () => {
    const report = buildSampleReport(sample, analysis);
    const gemini = report.assistants[0].results.answers;
    const pricing = gemini.find((v) => v.prompt.id === "q4")!.findings;
    const freePlan = pricing.find((f) => f.kind === "inaccurate");
    expect(freePlan?.potential).toBe(false); // contradicts confirmed fact f2 (no free plan)
    const sap = gemini.find((v) => v.prompt.id === "q5")!.findings.find((f) => f.factId === "f3");
    expect(sap?.potential).toBe(true); // f3 is not confirmed by the company
  });

  it("without a saved reading, shows mentions and visibility gaps but no claims", () => {
    const report = buildSampleReport(sample, null);
    for (const a of report.assistants) {
      expect(a.checkedAnswers).toBe(0);
      expect(a.results.answers.flatMap((v) => v.findings).every((f) => f.kind === "visibility_gap")).toBe(true);
    }
    const claude = report.sideBySide.map((r) => r.cells.claude);
    expect(claude.every((c) => !c.checked)).toBe(true);
    expect(report.sideBySide[0].cells.gemini.mentioned).toBe(true);
    expect(report.sideBySide[0].cells.claude.mentioned).toBe(false);
  });

  it("ignores a saved reading if the answer text changed", () => {
    const edited = structuredClone(sample);
    edited.assistants.gemini.answers[3].answer += " Edited.";
    const report = buildSampleReport(edited, analysis);
    expect(report.assistants[0].checkedAnswers).toBe(4);
    expect(report.sideBySide[3].cells.gemini.checked).toBe(false);
  });

  it("rejects files with a discovery question that names the company or a missing answer", () => {
    const bad = structuredClone(template) as typeof template;
    bad.questions[0].text = "Is Tallyleaf the best carbon accounting tool?";
    expect(ManualSample.safeParse(bad).success).toBe(false);
    const missing = structuredClone(template) as typeof template;
    missing.assistants.claude.answers.pop();
    expect(ManualSample.safeParse(missing).success).toBe(false);
    for (const a of ASSISTANTS) expect(sample.assistants[a].answers).toHaveLength(5);
  });

  it("finds the exact passage a quote refers to", () => {
    const answer = "Tallyleaf  costs €290 per month [1, 2]. It has a trial.";
    expect(exactSpan("Tallyleaf costs €290 per month.", answer)).toBe("Tallyleaf  costs €290 per month");
    expect(exactSpan("tallyleaf costs €300", answer)).toBeNull();
  });
});

describe("competitor inclusion", () => {
  it("doesn't count a competitor in an answer to a question that names it", () => {
    const report = buildSampleReport(sample, analysis);
    const rows = report.assistants[0].results.competitors;
    // q3 is "What are the best alternatives to Carbonfolio?": Carbonfolio is counted out of 2, Emitrack out of 3.
    expect(rows.find((r) => r.name === "Carbonfolio")).toMatchObject({ total: 2 });
    expect(rows.find((r) => r.name === "Emitrack")).toMatchObject({ total: 3 });
    expect(rows.find((r) => r.isBrand)).toMatchObject({ total: 3 });
  });

  it("marks hand-collected answers as MANUAL, not as a Gemini audit", () => {
    const report = buildSampleReport(sample, analysis);
    expect(report.assistants.flatMap((a) => a.results.answers).every((v) => v.run.mode === "MANUAL")).toBe(true);
  });
});
