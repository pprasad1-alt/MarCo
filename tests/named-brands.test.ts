/** "Named most often" when no competitors are confirmed (Kira had none on kiraops.io). */
import { describe, expect, it } from "vitest";
import { namesFromLayout } from "@/lib/named-brands";
import { competitorMentions } from "@/lib/scorecard";
import scan from "../fixtures/samples/tally-scan-answers.json";
import type { AuditRun } from "@/lib/types";

const discovery = (scan as { answers: { type: string; question: string; answer: string }[] }).answers.filter((a) => a.type === "discovery");
const runs = discovery.map(
  (a, i) => ({ id: `r${i}`, promptId: `p${i}`, promptText: a.question, answer: a.answer, status: "completed", rawCitations: [] }) as unknown as AuditRun,
);

describe("named most often", () => {
  it("reads product names from list items, headings and bold text, not headings like 'Quick Pick' or plan names", () => {
    const names = namesFromLayout(discovery[0].answer);
    expect(names).toEqual(expect.arrayContaining(["Fillout", "Typeform", "Jotform", "Google Forms"]));
    expect(names).not.toEqual(expect.arrayContaining(["Quick Pick"]));
    expect(names.some((n) => /^(Pro|Basic|Plus|Bronze|AI)$/.test(n))).toBe(false);
  });

  it("lists the 5 brands named in the most discovery answers, plus the brand's own row", () => {
    const rows = competitorMentions({ runs, promptFor: () => ({ type: "discovery" }) as never, gaps: [], claims: [], competitors: [], brandName: "Tally" });
    const named = rows.filter((r) => r.named);
    expect(named).toHaveLength(5);
    expect(named.slice(0, 3).map((r) => r.count)).toEqual([3, 3, 3]);
    expect(named.map((r) => r.name)).toEqual(expect.arrayContaining(["Fillout", "Jotform", "Typeform"]));
    expect(rows.find((r) => r.isBrand)).toMatchObject({ name: "Tally", count: 3, total: 3 });
  });

  it("uses the saved reading's names when there is one, and only names that appear in the answer", () => {
    const run = { ...runs[0], analysis: { claims: [], relevantFactIds: [], namedBrands: ["fabriq", "Made Up Co"] } } as unknown as AuditRun;
    const rows = competitorMentions({ runs: [run], promptFor: () => ({ type: "discovery" }) as never, gaps: [], claims: [], competitors: [], brandName: "Tally" });
    expect(rows.filter((r) => r.named)).toEqual([]);
  });

  it("confirmed competitors keep the old list", () => {
    const rows = competitorMentions({ runs, promptFor: () => ({ type: "discovery" }) as never, gaps: [], claims: [], competitors: ["Typeform"], brandName: "Tally" });
    expect(rows.map((r) => r.name)).toEqual(["Typeform", "Tally"]);
  });
});
