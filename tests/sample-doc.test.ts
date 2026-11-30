/**
 * The Tally sample is built from its data document (fixtures/samples/tally-data.md)
 * by scripts/sample-from-doc.mjs. These tests check that every answer in tally.json
 * is the document's answer word for word, that the collector's notes are left out,
 * and that the formatting rules don't drop or change words.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DOC_SECTIONS, docAnswers, docFacts, docQuestions, plainAnswer, plainInline } from "@/lib/sample-doc";
import { ManualSample } from "@/lib/samples";

const dir = path.resolve(import.meta.dirname, "../fixtures/samples");
const md = readFileSync(path.join(dir, "tally-data.md"), "utf8");
const sample = ManualSample.parse(JSON.parse(readFileSync(path.join(dir, "tally.json"), "utf8")));

describe("Markdown to plain text", () => {
  it("removes formatting marks but keeps every word", () => {
    expect(plainInline("**1. Tally** (Best overall value). *(Note: try **Youform**.)*")).toBe("1. Tally (Best overall value). (Note: try Youform.)");
    const links: { title?: string; url?: string }[] = [];
    expect(plainInline("Website: [Tally](https://tally.so/?utm_source=chatgpt.com)", links)).toBe("Website: Tally");
    expect(links).toEqual([{ title: "Tally", url: "https://tally.so/?utm_source=chatgpt.com" }]);
    expect(plainInline("Submissions | Unlimited\\* and \\[Zapier+2\\] (\\~$24/mo) `?source=newsletter`")).toBe("Submissions | Unlimited* and [Zapier+2] (~$24/mo) ?source=newsletter");
  });

  it("turns table rows into lines and leaves out the collector's notes", () => {
    const text = plainAnswer([
      "> | Plan | Price |",
      "> | --- | --- |",
      "> | **Pro** | $29 |",
      ">",
      "> &#91;Follow-up buttons: Compare Tally vs. Fillout\\]",
      "> &#91;Interactive questionnaire: team size; button \"Go\"\\]",
      "> &#91;Tally+3\\]",
    ]);
    expect(text).toBe("Plan | Price\nPro | $29\n\n[Tally+3]");
  });
});

describe("the Tally sample matches its data document", () => {
  it("has the document's 5 questions, 12 facts (none confirmed by Tally) and company details", () => {
    expect(sample.slug).toBe("tally");
    expect(sample.isExample).toBe(false);
    expect(sample.company).toEqual({
      name: "Tally",
      url: "https://tally.so",
      category: "online form builder",
      competitors: ["Typeform", "Jotform", "Fillout", "Paperform", "Google Forms"],
    });
    expect(sample.collectedOn).toBe("2026-11-30");
    expect(sample.collectedBy).toBe("Paridhi Prasad");
    expect(sample.questions).toEqual(docQuestions(md));
    expect(sample.questions.map((q) => q.type)).toEqual(["discovery", "discovery", "discovery", "fact_verification", "fact_verification"]);
    expect(sample.questions[0].text).toBe("What are the best online form builder tools for creators, startups, and growing teams?");
    expect(sample.facts.map(({ confirmedByCompany, ...f }) => (expect(confirmedByCompany).toBe(false), f))).toEqual(docFacts(md));
    expect(sample.facts).toHaveLength(12);
  });

  it("records the apps as collected: Claude's model by name, the others not recorded, web search on", () => {
    expect(sample.assistants.claude).toMatchObject({ modelShown: "Claude Sonnet 5.5", webSearchOn: true });
    expect(sample.assistants.chatgpt).toMatchObject({ modelShown: "Not recorded", webSearchOn: true });
    expect(sample.assistants.gemini).toMatchObject({ appName: "Gemini app", modelShown: "Not recorded", webSearchOn: true });
  });

  it("every answer is the document's answer, word for word", () => {
    for (const [key, heading] of Object.entries(DOC_SECTIONS)) {
      const fromDoc = docAnswers(md, heading);
      const inFile = sample.assistants[key as keyof typeof DOC_SECTIONS].answers;
      expect(inFile.map((a) => a.answer), key).toEqual(fromDoc.map((a) => a.answer));
      expect(inFile.map((a) => a.sources), key).toEqual(fromDoc.map((a) => a.sources));
    }
  });

  it("keeps the passages the review tables quote, and leaves out the bracketed notes", () => {
    const text = (a: keyof typeof DOC_SECTIONS, q: string) => sample.assistants[a].answers.find((x) => x.questionId === q)!.answer;
    expect(text("claude", "q4")).toContain("Features like workspaces, custom email domains and SSO are reserved for this tier.");
    expect(text("chatgpt", "q5")).toContain("Use Tally AI to generate, edit, and troubleshoot forms using natural-language instructions.");
    expect(text("gemini", "q5")).toMatch(/^"Tally" most commonly refers to TallyPrime \(the business accounting and ERP software\)/);
    expect(text("gemini", "q4")).toContain("$290 / year (~$24/mo)");
    for (const a of Object.keys(DOC_SECTIONS) as (keyof typeof DOC_SECTIONS)[]) {
      for (const x of sample.assistants[a].answers) {
        expect(x.answer).not.toMatch(/Follow-up buttons|Interactive questionnaire|\*\*|\]\(http|&#91;/);
      }
    }
  });
});

describe("the Tally report's labels (saved reading, analysis v3)", () => {
  // Imported lazily so the tests above don't depend on the saved reading.
  it("matches the review tables where it matters", async () => {
    const { loadSample } = await import("@/lib/sample-registry");
    const found = loadSample("tally");
    if (!found?.ok) throw new Error("tally sample didn't load");
    const by = (a: string, q: string) => found.report.assistants.find((x) => x.assistant === a)!.results.answers.find((v) => v.prompt.id === q)!.findings;

    // Claude Q4: workspaces and custom email domains aren't Business-only (F4 puts them in Pro).
    const claudeQ4 = by("claude", "q4").find((f) => f.quote.includes("workspaces, custom email domains"));
    expect(claudeQ4).toMatchObject({ kind: "inaccurate", potential: true });
    // Gemini app Q5 leads with TallyPrime: brand confusion, plus Tally AI left out.
    expect(by("gemini", "q5").some((f) => f.kind === "brand_confusion" && f.quote.startsWith("TallyPrime"))).toBe(true);
    expect(by("gemini", "q5").filter((f) => f.kind === "coverage_gap").map((f) => f.factId)).toEqual(["f7"]);
    // ChatGPT names Tally AI: no gap. Claude only sets TallyPrime aside: no brand confusion.
    expect(by("chatgpt", "q5").some((f) => f.kind === "coverage_gap")).toBe(false);
    expect(found.report.assistants.find((x) => x.assistant === "claude")!.results.answers.some((v) => v.findings.some((f) => f.kind === "brand_confusion"))).toBe(false);

    for (const a of found.report.assistants) {
      for (const v of a.results.answers) {
        // Coverage gaps only on the two fact questions; every finding stays potential (no fact confirmed by Tally).
        if (v.prompt.type === "discovery") expect(v.findings.some((f) => f.kind === "coverage_gap"), `${a.assistant} ${v.prompt.id}`).toBe(false);
        for (const f of v.findings) {
          if (f.kind !== "unverifiable") expect(f.potential, `${a.assistant} ${v.prompt.id} ${f.kind}`).toBe(true);
          if (f.kind !== "coverage_gap" && f.kind !== "visibility_gap") expect(v.run.answer!.includes(f.quote)).toBe(true);
        }
      }
      // Tally was named in every discovery answer.
      expect(a.results.scorecard.find((m) => m.id === "unaided-mention")).toMatchObject({ count: 3, total: 3 });
    }
  });
});
