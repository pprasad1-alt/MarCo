/** The Gemini draft writer (mocked replies only): blocks linked to facts, drift left unlinked, format rules, template after two failures. */
import { describe, expect, it } from "vitest";
import { staysWithinFacts, writeDraft } from "@/lib/draft-writer";
import { checkDraftClaims } from "@/lib/drafts";
import { canApproveDraft as canApprove } from "@/lib/types";
import { draftDestinationLabel } from "@/lib/actions";
import type { Fact } from "@/lib/types";
const canApproveDraft = (claimChecks: ReturnType<typeof checkDraftClaims>) => canApprove({ claimChecks });

const fact = (id: string, value: string): Fact =>
  ({ id, brandId: "b", topic: "Product and features", value, sourceUrl: "https://kiraops.io", confirmed: true, rejected: false, version: 1, createdAt: "2026-12-01T00:00:00Z" }) as unknown as Fact;

const FACTS = [
  fact("f1", "Replaces whiteboards and spreadsheets with an AI-guided operating system for daily huddles"),
  fact("f2", "Tracks SQDIP, actions, KPIs, and issues in real time"),
  fact("f3", "Integrates without replacing existing MES, ERP, or SCADA systems"),
  fact("f4", "AI-powered Manufacturing Intelligence finds micro-stoppages, bottlenecks, and process variation"),
  fact("f5", "AI-guided 5 Why helps teams solve root causes and captures solutions in the Intelligence Vault"),
  fact("f9", "Helps plant managers, operations leaders, and frontline teams detect abnormalities faster and assign clear ownership"),
];
const brand = { name: "Kira", category: "manufacturing operations software" };

describe("writeDraft", () => {
  it("links each faithful sentence to its fact, so the draft can be approved", async () => {
    const call = (async () => ({
      blocks: [
        { type: "heading", text: "Daily huddles" },
        { type: "paragraph", text: "Kira replaces whiteboards and spreadsheets with an AI-guided operating system for daily huddles.", factIds: ["f1"] },
        { type: "paragraph", text: "It tracks:", factIds: ["f2"] },
        { type: "bullets", items: ["SQDIP", "Actions and KPIs", "Issues in real time"], factIds: ["f2"] },
        { type: "paragraph", text: "Kira works alongside your existing MES, ERP or SCADA systems without replacing them.", factIds: ["f3"] },
      ],
    })) as never;
    const out = await writeDraft({ brand, facts: FACTS, destination: "Your product page", call });
    expect(out.writtenBy).toBe("ai");
    expect(out.text).toBe(
      "## Daily huddles\n\nKira replaces whiteboards and spreadsheets with an AI-guided operating system for daily huddles.\n\nIt tracks:\n\n- SQDIP\n- Actions and KPIs\n- Issues in real time\n\nKira works alongside your existing MES, ERP or SCADA systems without replacing them.",
    );
    expect(out.links.map((l) => l.factId)).toEqual(["f1", "f2", "f3"]);
    const checks = checkDraftClaims(out.text, FACTS, out.links, "page_section");
    expect(canApproveDraft(checks)).toBe(true);
  });

  it("leaves a sentence that adds claims unlinked, which blocks approval", async () => {
    const call = (async () => ({
      blocks: [
        { type: "heading", text: "Real-time tracking" },
        { type: "paragraph", text: "Kira tracks SQDIP, actions, KPIs, and issues in real time.", factIds: ["f2"] },
        { type: "paragraph", text: "Kira is trusted by 500 global manufacturers to cut downtime by 40%.", factIds: ["f4"] },
      ],
    })) as never;
    const out = await writeDraft({ brand, facts: FACTS, destination: "Your product page", call });
    expect(out.links.map((l) => l.factId)).toEqual(["f2"]);
    expect(canApproveDraft(checkDraftClaims(out.text, FACTS, out.links, "page_section"))).toBe(false);
  });

  it("a bullet with a number no fact states is never linked, even inside a lead-in group", async () => {
    const call = (async () => ({
      blocks: [
        { type: "heading", text: "What Kira tracks" },
        { type: "paragraph", text: "Kira tracks:", factIds: ["f2"] },
        { type: "bullets", items: ["SQDIP", "KPIs", "Issues in real time, 24 hours a day"], factIds: ["f2"] },
      ],
    })) as never;
    const out = await writeDraft({ brand, facts: FACTS, destination: "Your product page", call });
    expect(out.writtenBy).toBe("ai");
    const checks = checkDraftClaims(out.text, FACTS, out.links, "page_section");
    expect(checks).toHaveLength(1);
    expect(checks[0].supported).toBe(false);
  });

  it("a reply that breaks the format rules is retried, then the template is used", async () => {
    const replies = [
      // No heading.
      { blocks: [{ type: "paragraph", text: "Kira tracks SQDIP, actions, KPIs, and issues in real time.", factIds: ["f2"] }] },
      // A heading that makes a claim, and bullets with only 2 items.
      { blocks: [{ type: "heading", text: "The #1 huddle tool" }, { type: "bullets", items: ["SQDIP", "KPIs"], factIds: ["f2"] }] },
    ];
    let calls = 0;
    const call = (async () => replies[calls++]) as never;
    const out = await writeDraft({ brand, facts: FACTS.slice(0, 2), destination: "Your product page", call });
    expect(calls).toBe(2);
    expect(out.writtenBy).toBe("template");
    expect(out.text.startsWith("## ")).toBe(true);
  });

  it("an FAQ question must name the brand and never be a 'What are the best' question", async () => {
    let calls = 0;
    const call = (async () => {
      calls++;
      return {
        blocks: [
          { type: "heading", text: calls === 1 ? "What are the best manufacturing operations software tools?" : "Does Kira replace whiteboards?" },
          { type: "paragraph", text: "Yes. Kira replaces whiteboards and spreadsheets with an AI-guided operating system for daily huddles.", factIds: ["f1"] },
        ],
      };
    }) as never;
    const out = await writeDraft({ brand, facts: FACTS, destination: "Your FAQ page", format: "faq", call });
    expect(calls).toBe(2);
    expect(out.writtenBy).toBe("ai");
    expect(out.text.split("\n")[0]).toBe("## Does Kira replace whiteboards?");
    expect(canApproveDraft(checkDraftClaims(out.text, FACTS, out.links, "faq"))).toBe(true);
  });

  it("falls back to the template after two failed calls", async () => {
    let calls = 0;
    const call = (async () => {
      calls++;
      throw new Error("busy");
    }) as never;
    const out = await writeDraft({ brand, facts: FACTS, destination: "Your product page", call });
    expect(calls).toBe(2);
    expect(out.writtenBy).toBe("template");
    expect(out.text.startsWith("## About Kira\n\n- Kira replaces whiteboards")).toBe(true);
    expect(out.text).not.toMatch(/offers replaces|aI-/);
    expect(canApproveDraft(checkDraftClaims(out.text, FACTS, out.links, "page_section"))).toBe(true);
  });

  it("checks numbers and wording against the linked facts", () => {
    expect(staysWithinFacts("Kira offers a 60-day pilot.", [fact("x", "Offers a 30-day pilot for selected manufacturing teams")], "Kira")).toBe(false);
    expect(staysWithinFacts("Kira offers selected manufacturing teams a 30-day pilot.", [fact("x", "Offers a 30-day pilot for selected manufacturing teams")], "Kira")).toBe(true);
    expect(staysWithinFacts("Anything.", [], "Kira")).toBe(false);
  });
});

describe("draftDestinationLabel", () => {
  it("never writes 'your a page'", () => {
    expect(draftDestinationLabel("A page that answers this buyer question")).toBe("a page that answers this buyer question");
    expect(draftDestinationLabel("Pricing page")).toBe("your pricing page");
    expect(draftDestinationLabel("Your homepage")).toBe("your homepage");
  });
});
