/** Snapshot and deep report findings in plain words: AI said, what the website says, the problem. No AI calls. */
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runSnapshotToEnd, startSnapshot } from "@/lib/audit";
import { resolveMode } from "@/lib/mode";
import { missingThing, plainFromFinding, problemSentence, sentencesOf, shortFact, whyItMatters, wrongFigure, type FindingInput } from "@/lib/plain-finding";
import { buildSnapshotResults } from "@/lib/results";
import { getSnapshotBundle } from "@/lib/store";
import { BANNED_SUMMARY_WORDS } from "@/lib/summary";

const MOCK = resolveMode({});
let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "marco-plain-"));
  process.env.MARCO_DATA_DIR = dir;
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const base: FindingInput = {
  id: "f1",
  kind: "inaccurate",
  quote: "",
  question: "How much does Acme cost?",
  focusArea: "pricing_plans",
  citations: [],
  fact: null,
};

describe("plain finding rules", () => {
  it("takes the one sentence that carries the problem, word for word", () => {
    const quote = "Acme is a form builder. It costs $49 per month for teams. Many people like it.";
    const s = problemSentence(quote, "Team plan: $29/month");
    expect(s).toBe("It costs $49 per month for teams.");
    expect(quote).toContain(s);
    expect(problemSentence("Only one sentence here.", "x")).toBe("Only one sentence here.");
    expect(sentencesOf("- First item\n- Second item.")).toEqual(["- First item", "- Second item."]);
  });

  it("names the wrong figure only when there's exactly one, with the same unit", () => {
    expect(wrongFigure("Acme has a free plan for up to 10 users.", "Free plan for up to 5 users")).toBe("it said 10 users, not 5 users");
    expect(wrongFigure("Acme starts at about $12 per user per month.", "Team plan from $8 per user per month")).toBe("it said $12, not $8");
    expect(wrongFigure("Acme costs $12 or $15.", "Team plan from $8")).toBeNull();
    expect(wrongFigure("Acme has 10 integrations.", "Free plan for up to 5 users")).toBeNull();
  });

  it("keeps a website line short without rewording it", () => {
    expect(shortFact("Free plan for up to 5 users.")).toBe("Free plan for up to 5 users");
    const long =
      "Pro adds: remove branding, custom domains, unlimited team members, workspaces and folders, custom CSS, custom email domains, partial submissions";
    expect(shortFact(long, "Features like workspaces, custom email domains and SSO are reserved for this tier.")).toBe(
      "Pro adds: workspaces and folders, custom email domains, …",
    );
    expect(shortFact(long)).toBe("Pro adds: remove branding, custom domains, unlimited team members, …");
    const prose = "A".repeat(10) + " word".repeat(40);
    expect(shortFact(prose).length).toBeLessThanOrEqual(91);
    expect(shortFact(prose).endsWith("…")).toBe(true);
  });

  it("an omission quotes nothing and names what was left out, keeping names as written", () => {
    const p = plainFromFinding(
      { ...base, kind: "coverage_gap", focusArea: "product_features", fact: { value: "Tally AI (free): generate, edit and fix forms", sourceUrl: "https://tally.so/features" } },
      { assistant: "Gemini", brand: "Tally" },
    );
    expect(p.problem).toBe("Gemini didn't mention Tally AI.");
    expect(p.ai).toMatchObject({ type: "omission", missing: "Tally AI" });
    expect(p.website).toEqual({ page: "tally.so/features", href: "https://tally.so/features", text: "Tally AI (free): generate, edit and fix forms" });
    expect(missingThing("Built-in time tracking on every task")).toBe("Built-in time tracking on every task");
    const q = plainFromFinding({ ...base, kind: "coverage_gap", fact: { value: "Built-in time tracking on every task", sourceUrl: null } }, { assistant: "Gemini", brand: "FlowOps" });
    expect(q.problem).toBe("Gemini didn't mention built-in time tracking on every task.");
  });

  it("not mentioned: the question, the brand, no website line", () => {
    const p = plainFromFinding(
      { ...base, kind: "visibility_gap", quote: "The best tools are **Asana** and **Trello**.", question: "What are the best PM tools?" },
      { assistant: "Gemini", brand: "FlowOps" },
    );
    expect(p.problem).toBe("Gemini didn't name you when a buyer asked.");
    expect(p.ai).toMatchObject({ type: "omission", missing: "FlowOps", question: "What are the best PM tools?" });
    expect(p.website).toBeNull();
  });

  it("brand confusion names the other product", () => {
    const p = plainFromFinding({ ...base, kind: "brand_confusion", quote: "TallyPrime is an accounting app." }, { assistant: "Gemini", brand: "Tally" });
    expect(p.problem).toBe("Gemini described a different product: TallyPrime.");
    expect(whyItMatters(p, "product_features", { company: "Tally" })).toBe("A buyer may mix Tally up with TallyPrime and skip Tally.");
  });

  it("public pages write about the company by name, never you or your", () => {
    for (const kind of ["inaccurate", "partly_accurate", "coverage_gap", "visibility_gap", "brand_confusion", "unverifiable"] as const) {
      for (const focusArea of ["pricing_plans", "product_features", "integrations", "comparisons_alternatives", "use_cases_customers", "company_credibility"] as const) {
        const p = plainFromFinding({ ...base, kind, focusArea, quote: "Acme does things." }, { assistant: "Gemini", brand: "Acme", company: "Acme" });
        const text = `${p.problem} ${whyItMatters(p, focusArea, { company: "Acme" })}`;
        expect(text, `${kind} ${focusArea}`).not.toMatch(/\b(you|your)\b/i);
        expect(text).not.toMatch(BANNED_SUMMARY_WORDS);
        const own = `${plainFromFinding({ ...base, kind, focusArea, quote: "Acme does things." }, { assistant: "Gemini", brand: "Acme" }).problem}`;
        expect(own).not.toMatch(/\bAcme's\b/);
      }
    }
  });
});

describe("plain findings on the mock FlowOps snapshot", () => {
  it("every top finding: quote from the answer, one sentence; website line inside its fact", async () => {
    const s = await startSnapshot("https://flowops.com", MOCK);
    if (!s.ok) throw new Error(s.error);
    await runSnapshotToEnd(s.auditId, MOCK);
    const results = buildSnapshotResults((await getSnapshotBundle(s.auditId))!);
    expect(results.topFindings.length).toBeGreaterThan(0);
    const problems: string[] = [];
    for (const f of results.topFindings) {
      const answer = results.answers.find((a) => a.findings.some((x) => x.id === f.id))!.run.answer ?? "";
      const p = plainFromFinding(f, { assistant: "Gemini", brand: "FlowOps" });
      problems.push(p.problem);
      if (p.ai.type === "quote") {
        expect(answer).toContain(p.ai.quote);
        expect(sentencesOf(p.ai.quote).length).toBe(1);
      }
      if (p.website && f.fact) for (const part of p.website.text.replace(/, …$/, "").split(/:\s|,\s/)) expect(f.fact.value).toContain(part);
      expect(p.problem.split(/(?<=\.)\s+/).length).toBe(1);
    }
    expect(problems).toContain("Gemini got your pricing wrong: it said 10 users, not 5 users.");
    expect(problems).toContain("Gemini didn't name you when a buyer asked.");
  });
});
