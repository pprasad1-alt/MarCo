/** The Gemini draft writer: sentences linked to facts, drift left unlinked, template after two failures. */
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
      sentences: [
        { text: "Kira replaces whiteboards and spreadsheets with an AI-guided operating system for daily huddles.", factIds: ["f1"] },
        { text: "It tracks SQDIP, actions, KPIs and issues in real time.", factIds: ["f2"] },
        { text: "Kira works alongside your existing MES, ERP or SCADA systems without replacing them.", factIds: ["f3"] },
      ],
    })) as never;
    const out = await writeDraft({ brand, facts: FACTS, destination: "Your product page", call });
    expect(out.writtenBy).toBe("ai");
    expect(out.links).toHaveLength(3);
    const checks = checkDraftClaims(out.text, FACTS, out.links);
    expect(canApproveDraft(checks)).toBe(true);
  });

  it("leaves a sentence that adds claims unlinked, which blocks approval", async () => {
    const call = (async () => ({
      sentences: [
        { text: "Kira tracks SQDIP, actions, KPIs, and issues in real time.", factIds: ["f2"] },
        { text: "Kira is the leading platform, trusted by 500 global manufacturers to cut downtime by 40%.", factIds: ["f4"] },
      ],
    })) as never;
    const out = await writeDraft({ brand, facts: FACTS, destination: "Your product page", call });
    expect(out.links.map((l) => l.factId)).toEqual(["f2"]);
    expect(canApproveDraft(checkDraftClaims(out.text, FACTS, out.links))).toBe(false);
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
    expect(out.text).toContain("Kira's AI-powered Manufacturing Intelligence finds");
    expect(out.text).not.toMatch(/offers replaces|aI-/);
    expect(canApproveDraft(checkDraftClaims(out.text, FACTS))).toBe(true);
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
