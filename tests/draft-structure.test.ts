/**
 * Structured drafts: the Tally sample texts, the format rules of the fixed templates, claim grouping
 * (a lead-in and its bullets are one claim), structural lines, safe rendering and exports. No AI calls.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DraftView } from "@/components/marco/draft-view";
import { claimUnits, WORD_LIMITS } from "@/lib/draft-formats";
import { parseDraft, wordCount } from "@/lib/draft-markup";
import { faqQuestion, templateFormatDraft, type TemplateInput } from "@/lib/draft-templates";
import { checkDraftClaims } from "@/lib/drafts";
import { draftBodyHtml, draftBodyMarkdown, draftToHtml, draftToMarkdown } from "@/lib/export";
import { buildSampleActionCards } from "@/lib/sample-actions";
import { loadSample } from "@/lib/sample-registry";
import { canApproveDraft, type Draft, type Fact } from "@/lib/types";

const TARGETS: Record<string, Record<string, string>> = {
  "fix-plan-features": {
    page_section: `## What each paid plan adds

Pro adds:

- Workspaces and folders
- Custom email domains
- Custom domains
- Branding removal
- Unlimited team members

Business costs $89/month, or $890/year, and adds:

- Submission data retention controls
- Respondent email verification
- 90-day version history`,
    faq: `## Are workspaces and custom email domains in Tally Pro or Business?

They're in Pro. Pro also adds custom domains, branding removal and unlimited team members. Business costs $89/month, or $890/year, and adds data retention controls, respondent email verification and 90-day version history.`,
    listing_request: `Subject: A correction about Tally's plans

Hi [Name],

I'm [Your name] from Tally. An AI assistant cited your page ([link to your page]) and said: “Features like workspaces, custom email domains and SSO are reserved for this tier.”

Here's what Tally's plans include today:

- Workspaces and custom email domains are part of Tally Pro.
- Tally Business costs $89/month, or $890/year, and adds submission data retention controls, respondent email verification and 90-day version history.

Source: https://tally.so/features

Could you update your page to match?

Thanks,
[Your name]
[Role], Tally`,
  },
  "fix-tally-ai": {
    page_section: `## Tally AI

Describe the form you want in plain language, and Tally AI builds it. You can also ask it to edit or fix an existing form. Tally AI is free.`,
    faq: `## Does Tally have AI form generation?

Yes. Tally AI generates, edits and fixes forms from plain-language instructions, and it's free.`,
    listing_request: `Subject: Adding Tally AI to your page about Tally

Hi [Name],

I'm [Your name] from Tally. Your page about form builders ([link to your page]) is cited by AI assistants, which didn't mention Tally AI when describing Tally.

- Tally AI generates, edits and fixes forms from plain-language instructions.
- It's free.

Source: https://tally.so/features

Could you consider adding it?

Thanks,
[Your name]
[Role], Tally`,
  },
};

function sampleCards() {
  const found = loadSample("tally");
  if (!found || !found.ok) throw new Error("Tally sample missing");
  return buildSampleActionCards(found.report)!;
}

const fact = (id: string, value: string, factType: Fact["factType"], sourceUrl = "https://acme.example/features"): Fact =>
  ({ id, brandId: "b", factType, value, sourceUrl, confirmed: true, rejected: false, version: 1, confirmedAt: null }) as unknown as Fact;

const FEATURES = [
  fact("a1", "Integrations: Slack, Microsoft Teams, Zapier, HubSpot, Salesforce, Notion", "integration"),
  fact("a2", "Replaces whiteboards and spreadsheets with live digital boards", "product_feature"),
  fact("a3", "Built-in time tracking on every task", "product_feature"),
  fact("a4", "Shift handover notes with photos", "product_feature"),
];
const PRICING = [
  fact("p1", "Team: $8 per user per month", "pricing", "https://acme.example/pricing"),
  fact("p2", "Pro adds: single sign-on, audit logs, custom roles, priority support", "pricing", "https://acme.example/pricing"),
];
const CASES: { name: string; input: TemplateInput }[] = [
  { name: "inaccurate pricing", input: { brandName: "Acme", category: "form builder", facts: PRICING, kind: "inaccurate", wrongText: "Acme's Team plan costs $12 per user per month, billed annually, and comes with every feature." } },
  { name: "coverage gap, one labelled feature", input: { brandName: "Acme", facts: [fact("c1", "Acme AI (free): build forms from a sentence", "product_feature")], kind: "coverage_gap" } },
  { name: "visibility gap, several facts", input: { brandName: "Acme", category: "operations software", facts: FEATURES, kind: "visibility_gap", pageUrl: "https://reviews.example.org/best-ops-tools" } },
  { name: "integrations list", input: { brandName: "Acme", facts: [FEATURES[0]], kind: "coverage_gap" } },
];

describe("Tally sample drafts", () => {
  it("each draft is exactly the target text, and every claim is linked to a fact", () => {
    const cards = sampleCards();
    for (const [id, formats] of Object.entries(TARGETS)) {
      const card = cards.find((c) => c.id === id)!;
      expect(card, id).toBeDefined();
      for (const [format, text] of Object.entries(formats)) {
        const d = card.drafts!.find((x) => x.format === format)!;
        expect(d.text, `${id} ${format}`).toBe(text);
        expect(d.checks.length, `${id} ${format}`).toBeGreaterThan(0);
        expect(canApproveDraft({ claimChecks: d.checks }), `${id} ${format}`).toBe(true);
        expect(wordCount(d.text), `${id} ${format}`).toBeLessThanOrEqual(WORD_LIMITS[d.format]);
      }
    }
  });

  it("a lead-in and its bullets are one claim, linked to every fact it relies on", () => {
    const d = sampleCards().find((c) => c.id === "fix-plan-features")!.drafts![0];
    expect(d.checks.map((c) => c.claimText)).toEqual([
      "Pro adds: Workspaces and folders, Custom email domains, Custom domains, Branding removal, Unlimited team members",
      "Business costs $89/month, or $890/year, and adds: Submission data retention controls, Respondent email verification, 90-day version history",
    ]);
    expect(d.checks[1].factIds).toEqual(["f3", "f5"]);
  });
});

describe("format rules (fixed templates)", () => {
  for (const { name, input } of CASES) {
    it(`${name}: every format is structured, short and fully linked`, () => {
      for (const format of ["page_section", "faq", "listing_request"] as const) {
        const { text, links } = templateFormatDraft(format, input);
        const blocks = parseDraft(text);
        expect(wordCount(text), `${format}\n${text}`).toBeLessThanOrEqual(WORD_LIMITS[format]);
        expect(canApproveDraft({ claimChecks: checkDraftClaims(text, input.facts as Fact[], links, format) }), `${format}\n${text}`).toBe(true);
        // Never one sentence per fact joined into a single line.
        expect(text.includes("\n"), text).toBe(true);
        if (format === "page_section") {
          expect(blocks[0].type).toBe("heading");
          if (blocks[0].type === "heading") expect(blocks[0].text).not.toMatch(/\d/);
        }
        if (format === "faq") {
          expect(blocks[0].type).toBe("heading");
          if (blocks[0].type === "heading") {
            expect(blocks[0].text).toMatch(/\?$/);
            expect(blocks[0].text).toContain(input.brandName);
            expect(blocks[0].text).not.toMatch(/^What are the best/i);
          }
        }
        if (format === "listing_request") {
          expect(text.startsWith("Subject: ")).toBe(true);
          expect(text).toContain("Hi [Name],");
          expect(text).toContain(`I'm [Your name] from ${input.brandName}.`);
          expect(text).toMatch(/\n\[Your name\]\n\[Role\], Acme$/);
          expect(text).toMatch(/\nSource: https:\/\/acme\.example\//);
          expect(blocks.some((b) => b.type === "bullets")).toBe(true);
          // Sent to a third-party page, never the brand's own site.
          expect(text).not.toMatch(/your page \(https:\/\/acme\.example/);
        }
      }
    });
  }

  it("page section: 3 or more items become bullets under a lead-in; 1 or 2 stay as sentences", () => {
    const list = templateFormatDraft("page_section", { brandName: "Acme", facts: [FEATURES[0]], kind: "coverage_gap" }).text;
    expect(list).toBe("## Integrations\n\nIntegrations:\n\n- Slack\n- Microsoft Teams\n- Zapier\n- HubSpot\n- Salesforce");
    const two = templateFormatDraft("page_section", { brandName: "Acme", facts: FEATURES.slice(1, 3), kind: "coverage_gap" }).text;
    expect(two).toBe("## Features\n\nAcme replaces whiteboards and spreadsheets with live digital boards. Acme offers built-in time tracking on every task.");
    const three = templateFormatDraft("page_section", { brandName: "Acme", facts: FEATURES.slice(1), kind: "coverage_gap" }).text;
    expect(parseDraft(three).filter((b) => b.type === "bullets")).toHaveLength(1);
  });

  it("FAQ questions are about the brand and the fact, never the raw buyer question", () => {
    expect(faqQuestion({ brandName: "Kira", facts: FEATURES.slice(1), kind: "visibility_gap" }).question).toBe("What is Kira used for?");
    expect(faqQuestion({ brandName: "Acme", facts: PRICING, kind: "inaccurate" }).question).toBe("What's in each Acme plan?");
    expect(faqQuestion({ brandName: "Acme", facts: [fact("x", "Acme AI (free): build forms from a sentence", "product_feature")] }).question).toBe("What is Acme AI?");
    expect(faqQuestion({ brandName: "Acme", facts: [fact("x", "Offline mode: works without a connection", "product_feature")] })).toEqual({ question: "Does Acme have offline mode?", yesNo: true });
    const faq = templateFormatDraft("faq", { brandName: "Acme", facts: [fact("x", "Offline mode: works without a connection", "product_feature")] }).text;
    expect(faq.split("\n\n")[1].startsWith("Yes. ")).toBe(true);
  });

  it("listing request quotes only one short wrong sentence and names the cited page", () => {
    const long = "Acme's Team plan costs $12 per user per month, billed annually, and it also comes with every single feature that the company has ever shipped to its customers so far.";
    const { text } = templateFormatDraft("listing_request", { brandName: "Acme", facts: PRICING, kind: "inaccurate", wrongText: long, pageUrl: "https://reviews.example.org/acme" });
    expect(text).toContain("An AI assistant cited your page (https://reviews.example.org/acme) and said: “Acme's Team plan costs $12");
    expect(text).toMatch(/so far\.”|…”/);
    expect(text.match(/“([^”]+)”/)![1].split(" ").length).toBeLessThanOrEqual(26);
    expect(text).toContain("Here's what Acme's plans include today:");
    expect(text).toContain("Could you update your page to match?");
    const unsafe = templateFormatDraft("listing_request", { brandName: "Acme", facts: PRICING, kind: "inaccurate", wrongText: "x", pageUrl: "javascript:alert(1)" }).text;
    expect(unsafe).toContain("([link to your page])");
  });
});

describe("claim checks on structured drafts", () => {
  const facts = [fact("f4", "Pro adds: remove branding, custom domains, unlimited team members, workspaces and folders", "pricing")];

  it("a lead-in plus short bullets passes as one claim, found automatically", () => {
    const text = "## What Pro adds\n\nPro adds:\n\n- Custom domains\n- Remove branding\n- Workspaces and folders";
    const checks = checkDraftClaims(text, facts, [], "page_section");
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ supported: true, factId: "f4" });
  });

  it("a bullet with a number the facts don't state fails, even when linked by hand", () => {
    const text = "## What Pro adds\n\nPro adds:\n\n- Custom domains\n- Branding removal\n- 50 team members";
    const auto = checkDraftClaims(text, facts, [], "page_section");
    expect(auto[0].supported).toBe(false);
    const claimText = claimUnits(text, "page_section")[0].text;
    const linked = checkDraftClaims(text, facts, [{ claimText, factId: "f4" }], "page_section");
    expect(linked[0].supported).toBe(false);
  });

  it("headings and listing lines are structural; a heading with a claim is checked", () => {
    const listing = TARGETS["fix-plan-features"].listing_request;
    expect(claimUnits(listing, "listing_request").map((u) => u.text)).toEqual([
      "Workspaces and custom email domains are part of Tally Pro.",
      "Tally Business costs $89/month, or $890/year, and adds submission data retention controls, respondent email verification and 90-day version history.",
    ]);
    const boast = checkDraftClaims("## The #1 form builder\n\nPro adds:\n\n- Custom domains\n- Branding removal\n- Workspaces and folders", facts, [], "page_section");
    expect(boast.map((c) => c.claimText)[0]).toBe("The #1 form builder");
    expect(canApproveDraft({ claimChecks: boast })).toBe(false);
    // A sentence added to a listing request is still checked.
    const extra = `${listing}\nTally is the leading form builder.`;
    expect(canApproveDraft({ claimChecks: checkDraftClaims(extra, facts, [], "listing_request") })).toBe(false);
  });

  it("a short FAQ opener is checked with the sentence after it", () => {
    expect(claimUnits(TARGETS["fix-tally-ai"].faq, "faq").map((u) => u.text)).toEqual([
      "Yes. Tally AI generates, edits and fixes forms from plain-language instructions, and it's free.",
    ]);
  });
});

describe("rendering and exports", () => {
  const hostile = "## Plans <script>alert(1)</script>\n\nSee [click](javascript:alert(1)) and <img src=x onerror=alert(1)> **bold**\n\n- <b>item</b>\n- second\n- third\n\nSource: javascript:alert(1)\nSource: https://tally.so/features";

  it("the draft view escapes everything and only links a Source line", () => {
    const html = renderToStaticMarkup(createElement(DraftView, { text: hostile, format: "page_section" }));
    expect(html).not.toMatch(/<script|<img|<b>|href="javascript/i);
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("<strong");
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('href="https://tally.so/features"');
    expect(html).toMatch(/<ul[^>]*>(?:<li>[^]*?<\/li>){3}<\/ul>/);
  });

  it("ticks follow each linked claim in the sample draft", () => {
    const d = sampleCards().find((c) => c.id === "fix-plan-features")!.drafts![0];
    const html = renderToStaticMarkup(createElement(DraftView, { text: d.text, format: d.format, checks: d.checks }));
    expect(html.match(/aria-label="Linked to a fact"/g)).toHaveLength(2);
  });

  it("Markdown and HTML exports keep headings and bullets and escape the rest", () => {
    const md = draftBodyMarkdown(TARGETS["fix-plan-features"].page_section);
    expect(md).toContain("## What each paid plan adds");
    expect(md).toContain("\n- Workspaces and folders\n- Custom email domains");
    expect(draftBodyMarkdown(hostile)).toContain("\\<script\\>");
    expect(draftBodyMarkdown(hostile)).toContain("**bold**");
    const html = draftBodyHtml(TARGETS["fix-plan-features"].page_section);
    expect(html).toContain("<h2>What each paid plan adds</h2>");
    expect(html).toContain("<li>Workspaces and folders</li>");
    const bad = draftBodyHtml(hostile);
    expect(bad).not.toMatch(/<script|<img|<b>|href="javascript/i);
    expect(bad.match(/<a /g)).toHaveLength(1);

    const draft = { id: "d", actionId: "a", revisionNumber: 2, text: TARGETS["fix-tally-ai"].listing_request, claimChecks: [], approvedAt: null, exportedAt: null, publishedAt: null, format: "listing_request" } as Draft;
    const ctx = { brandName: "Tally", destination: "Third-party listings", facts: [] };
    expect(draftToMarkdown(draft, ctx)).toContain("- Tally AI generates, edits and fixes forms from plain-language instructions.");
    expect(draftToMarkdown(draft, ctx)).toContain("\\[Your name\\]");
    expect(draftToHtml(draft, ctx)).toContain("<li>It&#39;s free.</li>");
  });
});
