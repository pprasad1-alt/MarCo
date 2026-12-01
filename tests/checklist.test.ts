/** The checklist page's examples must hold against MarCo's own data, and the page is listed for crawlers. */
import { describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import tally from "@/fixtures/samples/tally.json";
import { CHECKLIST } from "@/lib/checklist";
import { landingData } from "@/lib/landing";
import { summaryForShare } from "./helpers/summary-share";

type Src = { title?: string; url?: string };
const q1Sources = (a: "gemini" | "chatgpt" | "claude") =>
  (tally.assistants[a].answers.find((x) => x.questionId === "q1")?.sources ?? []).map((s: Src) => `${s.title ?? ""} ${s.url ?? ""}`.toLowerCase());

describe("AI visibility checklist", () => {
  it("has 9 steps, each with a reason and at least one action", () => {
    expect(CHECKLIST).toHaveLength(9);
    for (const c of CHECKLIST) {
      expect(c.why.length).toBeGreaterThan(20);
      expect(c.how.length).toBeGreaterThan(0);
    }
  });

  it("the Zapier and G2 example matches the Tally sample's sources", () => {
    expect(CHECKLIST.find((c) => c.id === "listings")?.example).toMatch(/all three assistants listed a Zapier article/);
    for (const a of ["gemini", "chatgpt", "claude"] as const) expect(q1Sources(a).some((s) => s.includes("zapier")), a).toBe(true);
    expect(q1Sources("claude").some((s) => s.includes("g2"))).toBe(true);
    expect(tally.questions.find((q) => q.id === "q1")?.text).toMatch(/^What are the best online form builder tools/);
  });

  it("the TallyPrime example matches the landing example", () => {
    expect(landingData()?.example?.quote).toMatch(/TallyPrime/);
    expect(CHECKLIST[0].example).toMatch(/“What are the main features of Tally\?” began by describing TallyPrime/);
  });

  it("is in the sitemap", () => {
    expect(sitemap().map((e) => e.url)).toContain(`${sitemap()[0].url.replace(/\/$/, "")}/ai-visibility-checklist`);
  });

  it("share-link summaries name the company instead of 'you'", () => {
    const s = summaryForShare("FlowOps");
    for (const line of s) expect(line, line).not.toMatch(/\byou\b|\byour\b/i);
    expect(s.join(" ")).toMatch(/FlowOps/);
    expect(s.join(" ")).not.toMatch(/FlowOps's/);
    expect(s).toContain("1 claim about FlowOps may conflict with its website.");
    expect(s).toContain("1 answer left out something FlowOps' website says.");
  });
});
