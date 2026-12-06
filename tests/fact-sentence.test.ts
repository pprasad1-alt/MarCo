/** The fallback draft template on the real Kira facts (kiraops.io run): grammatical, acronyms kept. */
import { describe, expect, it } from "vitest";
import { factSentence } from "@/lib/drafts";

const KIRA: Record<string, string> = {
  f1: "Replaces whiteboards and spreadsheets with an AI-guided operating system for daily huddles",
  f2: "Tracks SQDIP, actions, KPIs, and issues in real time",
  f3: "Integrates without replacing existing MES, ERP, or SCADA systems",
  f4: "AI-powered Manufacturing Intelligence finds micro-stoppages, bottlenecks, and process variation",
  f5: "AI-guided 5 Why helps teams solve root causes and captures solutions in the Intelligence Vault",
  f6: "Offers a 30-day pilot for selected manufacturing teams",
  f7: "Supported by NVIDIA Inception Program",
  f8: "Designed to support Pharma & Life Sciences production environments as well as several other manufacturing production environments",
  f9: "Helps plant managers, operations leaders, and frontline teams detect abnormalities faster and assign clear ownership",
};

describe("factSentence (fallback template)", () => {
  it("writes grammatical sentences for the Kira facts", () => {
    const s = (k: string) => factSentence("Kira", { value: KIRA[k] });
    expect(s("f1")).toBe("Kira replaces whiteboards and spreadsheets with an AI-guided operating system for daily huddles.");
    expect(s("f2")).toBe("Kira tracks SQDIP, actions, KPIs, and issues in real time.");
    expect(s("f3")).toBe("Kira integrates without replacing existing MES, ERP, or SCADA systems.");
    expect(s("f4")).toBe("Kira's AI-powered Manufacturing Intelligence finds micro-stoppages, bottlenecks, and process variation.");
    expect(s("f5")).toBe("Kira's AI-guided 5 Why helps teams solve root causes and captures solutions in the Intelligence Vault.");
    expect(s("f6")).toBe("Kira offers a 30-day pilot for selected manufacturing teams.");
    expect(s("f7")).toBe("Kira is supported by NVIDIA Inception Program.");
    expect(s("f8")).toMatch(/^Kira is designed to support Pharma & Life Sciences/);
    expect(s("f9")).toBe("Kira helps plant managers, operations leaders, and frontline teams detect abnormalities faster and assign clear ownership.");
  });

  it("never produces the old broken forms and never lowercases an acronym", () => {
    for (const v of Object.values(KIRA)) {
      const out = factSentence("Kira", { value: v });
      expect(out, out).not.toMatch(/offers (replaces|tracks|helps)|is aI|\baI-/);
      expect(out).toMatch(/\.$/);
    }
    expect(factSentence("Acme", { value: "Integrations include Slack and Jira" })).toBe("Acme's integrations include Slack and Jira.");
  });
});

describe("factSentence: plan feature lists and brand-led facts", () => {
  it("names the plan and keeps its capital", () => {
    expect(factSentence("Tally", { value: "Pro adds: remove branding, custom domains" })).toBe("Tally's Pro plan adds: remove branding, custom domains.");
    expect(factSentence("Tally", { value: "Business adds: respondent email verification" })).toBe("Tally's Business plan adds: respondent email verification.");
  });
  it("never lowercases the brand's own name", () => {
    expect(factSentence("Tally", { value: "Tally AI (free): generate, edit and fix forms in plain language" })).toBe(
      "Tally offers Tally AI (free): generate, edit and fix forms in plain language.",
    );
  });
});
