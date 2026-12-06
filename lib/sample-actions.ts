/**
 * "What to fix" on the Tally sample report (/sample/tally): action cards built from the sample's
 * saved findings and facts, with MarCo's normal rules (lib/priority.ts). No AI call of any kind:
 * every quote is taken word for word from the saved answers, the facts file or the stored tally.so
 * passages (fixtures/samples/tally-pages.json), and the drafts for cards 2 and 3 are written by hand
 * in this file, each sentence linked to a fact and run through the normal claim checks.
 *
 * The facts come from tally.so but aren't confirmed by Tally; the section says so in its label.
 * Nothing here can be approved, published or saved.
 */
import pages from "@/fixtures/samples/tally-pages.json";
import scan from "@/fixtures/samples/tally-scan-answers.json";
import { checkDraftClaims, type ClaimLink } from "@/lib/drafts";
import { DRAFT_FORMATS, type DraftFormat } from "@/lib/draft-formats";
import { contentCheckLabel, factSourceLabel, factWithSource } from "@/lib/findings";
import { effortFor, type Effort } from "@/lib/priority";
import type { Finding } from "@/lib/results";
import type { SampleReport } from "@/lib/samples";
import type { ActionOutcome, ClaimCheck, ContentCheckResult, EvidenceStrength, Fact, FindingKind, RawCitation } from "@/lib/types";

import { SAMPLE_ACTIONS_LABEL, SAMPLE_DRAFT_LABEL } from "@/lib/sample-labels";

export { SAMPLE_ACTIONS_LABEL, SAMPLE_DRAFT_LABEL };

/** When the tally.so wording behind the content checks was read (by hand, no AI). */
const SITE_CHECKED_ON = pages.checkedOn;

export type SampleDraft = { format: DraftFormat; text: string; checks: ClaimCheck[] };

/** A quote from a stored tally.so page, word for word. */
export type PageQuote = { text: string; url: string };

export type SampleActionCard = {
  /** Anchor id on the page, e.g. "fix-brand-confusion". */
  id: string;
  title: string;
  /** Finding type: sets the card's edge and badge. Matches the finding the card links from. */
  kind: FindingKind;
  outcome: ActionOutcome;
  assistant: string;
  observedIssue: string;
  /** The AI's words; null when there's nothing to show (ChatGPT's "nothing to fix" card). */
  evidence: { quote: string; attribution: string; citations: RawCitation[] } | null;
  /** More evidence from a different run (labelled as such on the card). */
  supportingEvidence?: { label: string; quote: string; attribution: string };
  priority: { relevance: 1 | 2 | 3; impact: 1 | 2 | 3; strength: EvidenceStrength } | null;
  effort: Effort | null;
  destination: string;
  contentCheck: { result: ContentCheckResult; label: string; note: string; quotes: PageQuote[] };
  recommendedAction: string;
  reason: string;
  /** The facts this card relies on (value + source; ids are internal and never shown). */
  facts: Pick<Fact, "id" | "value" | "sourceUrl">[];
  /** Cards 2 and 3 only: one hand-written draft per correction format. */
  drafts: SampleDraft[] | null;
  /** Findings in the assistant tabs that link to this card. */
  findingIds: string[];
  /** Assistant tabs that link to this card from their section heading (no single finding). */
  tabLinks: string[];
};

/** A passage from the stored tally.so pages, or null if it isn't there word for word. */
function pageQuote(url: string, text: string): PageQuote | null {
  const page = pages.pages.find((p) => p.url === url);
  return page?.passages.some((p) => p.includes(text)) ? { text, url } : null;
}

// Public page: the content check is worded in the third person ("Tally's website …").
function contentCheck(result: ContentCheckResult, note: string, quotes: PageQuote[]) {
  return { result, label: contentCheckLabel(result, "Tally"), note, quotes };
}

/** The sentence of the saved Gemini scan answer that says Tally has no AI form generation, word for word. */
export function scanAiClaim(): { quote: string; question: string } | null {
  const needle = "Tally is minimalist by design and doesn't offer native AI form generation";
  for (const a of scan.answers) {
    const i = a.answer.indexOf(needle);
    if (i < 0) continue;
    const end = a.answer.indexOf(".", i);
    return { quote: a.answer.slice(i, end + 1), question: a.question };
  }
  return null;
}

/**
 * Hand-written drafts: each format's text, and the fact each claim sentence is linked to.
 * Lines that aren't claims (the FAQ question, greeting, quoted AI words, "Source:" lines and
 * sign-off) are skipped by the claim checks (lib/draft-formats.ts).
 */
type WrittenDraft = { text: string; links: Record<string, string> };

function draftsFrom(facts: Fact[], written: Record<DraftFormat, WrittenDraft>): SampleDraft[] {
  return DRAFT_FORMATS.map((format) => {
    const { text, links } = written[format];
    const claimLinks: ClaimLink[] = Object.entries(links).map(([claimText, factId]) => ({ claimText, factId }));
    return { format, text, checks: checkDraftClaims(text, facts, claimLinks, format) };
  });
}

function tallyAiDrafts(brand: string, f7: Fact): SampleDraft[] {
  const s1 = "Tally AI lets you generate, edit and fix forms in plain language, free.";
  // Page section: three short sentences, no repetition, each linked to the Tally AI fact.
  const p1 = "Tally AI is free.";
  const p2 = "Describe the form you want in plain language, and Tally AI generates it.";
  const p3 = "You can also ask it to edit or fix an existing form.";
  const faq = "Tally AI lets you generate, edit and fix forms in plain language, and it's free.";
  return draftsFrom([f7], {
    page_section: { text: `${p1} ${p2} ${p3}`, links: { [p1]: f7.id, [p2]: f7.id, [p3]: f7.id } },
    faq: { text: `Q: Does ${brand} offer AI form generation?\n\nA: ${faq}`, links: { [faq]: f7.id } },
    listing_request: {
      text: [
        "Hello,",
        "",
        `I'm writing on behalf of ${brand} about your page that mentions tools like ours.`,
        "Your page doesn't mention Tally AI yet.",
        "",
        s1,
        `Source: ${f7.sourceUrl}`,
        "",
        "Could you please consider adding it?",
        "Thank you for your help.",
        `The ${brand} team`,
      ].join("\n"),
      links: { [s1]: f7.id },
    },
  });
}

function planDrafts(brand: string, f3: Fact, f4: Fact, f5: Fact, wrong: string): SampleDraft[] {
  const pro = `${brand} Pro adds workspaces and folders, custom email domains, custom domains, branding removal and unlimited team members.`;
  const business = `${brand} Business adds submission data retention controls, respondent email verification and 90-day version history.`;
  const price = "Business costs $89/month, or $890/year.";
  const proFaq = "Pro adds workspaces and folders, custom email domains, custom domains, branding removal and unlimited team members.";
  const businessFaq = "Business adds submission data retention controls, respondent email verification and 90-day version history.";
  const partOfPro = `Workspaces and custom email domains are part of ${brand} Pro.`;
  return draftsFrom([f3, f4, f5], {
    page_section: { text: `${pro} ${business} ${price}`, links: { [pro]: f4.id, [business]: f5.id, [price]: f3.id } },
    faq: {
      text: `Q: What does each paid ${brand} plan add?\n\nA: ${proFaq} ${businessFaq} ${price}`,
      links: { [proFaq]: f4.id, [businessFaq]: f5.id, [price]: f3.id },
    },
    listing_request: {
      text: [
        "Hello,",
        "",
        `I'm writing on behalf of ${brand} about your page that mentions us.`,
        `An AI assistant that cited your page said: “${wrong}”`,
        "",
        partOfPro,
        business,
        price,
        ...[...new Set([f3.sourceUrl, f4.sourceUrl, f5.sourceUrl])].map((u) => `Source: ${u}`),
        "",
        "Could you please update your page so it matches?",
        "Thank you for your help.",
        `The ${brand} team`,
      ].join("\n"),
      links: { [partOfPro]: f4.id, [business]: f5.id, [price]: f3.id },
    },
  });
}

/**
 * The four Tally action cards, or null when this isn't the Tally sample or a finding they rely on
 * is missing (so the section never shows a card without its evidence).
 */
export function buildSampleActionCards(report: SampleReport): SampleActionCard[] | null {
  const { sample } = report;
  if (sample.slug !== "tally") return null;
  const brand = sample.company.name;
  const by = (assistant: string) => report.assistants.find((a) => a.assistant === assistant);
  const gemini = by("gemini");
  const chatgpt = by("chatgpt");
  const claude = by("claude");
  if (!gemini || !chatgpt || !claude) return null;
  const findingsOf = (a: typeof gemini) => a.results.answers.flatMap((v) => v.findings);
  const find = (a: typeof gemini, pred: (f: Finding) => boolean) => findingsOf(a).find(pred);
  const answerOf = (a: typeof gemini, questionId: string) => a.results.answers.find((v) => v.prompt.id === questionId);

  // Facts from tally.so (not confirmed by Tally). Marked as checked here only so the claim checks
  // can run on these read-only sample drafts.
  const fact = (id: string): Fact | null => {
    const f = sample.facts.find((x) => x.id === id);
    return f ? { id: f.id, brandId: `sample-${sample.slug}`, factType: f.factType, value: f.value, sourceUrl: f.sourceUrl, confirmed: true, version: 1, confirmedAt: null } : null;
  };
  const f3 = fact("f3");
  const f4 = fact("f4");
  const f5 = fact("f5");
  const f7 = fact("f7");
  const f14 = fact("f14");
  if (!f3 || !f4 || !f5 || !f7 || !f14) return null;

  // 1. Gemini app: TallyPrime brand confusion.
  const confusion = find(gemini, (f) => f.kind === "brand_confusion" && /TallyPrime/.test(f.quote));
  // 2. Gemini app: left Tally AI out of its features answer (Q5). The scan's claim is extra evidence from a separate run.
  const aiGap = find(gemini, (f) => f.kind === "coverage_gap" && f.factId === "f7");
  const aiGapAnswer = aiGap ? answerOf(gemini, "q5") : undefined;
  const aiGapQuote = "Tally is a web-based form builder designed around a minimalist, document-style interface.";
  const scanClaim = scanAiClaim();
  // 3. Claude: Pro features placed in the Business plan.
  const tier = find(claude, (f) => f.kind === "inaccurate" && /workspaces, custom email domains/.test(f.quote));
  // ...and in the same answer, the Business price: $89 matches, $149 doesn't (partly accurate).
  const businessPrice = find(claude, (f) => f.kind === "partly_accurate" && /\$149/.test(f.quote));
  // Claude's features answer also left Tally AI out (same fix as Gemini's).
  const claudeAiGap = find(claude, (f) => f.kind === "coverage_gap" && f.factId === "f7");
  // 4. ChatGPT: every checked claim matched.
  const gptFindings = findingsOf(chatgpt);
  const gptAccurate = gptFindings.filter((f) => f.kind === "accurate");
  const gptWrong = gptFindings.filter((f) => f.kind === "inaccurate" || f.kind === "partly_accurate");

  const aboutQuote = pageQuote("https://tally.so/about", "we built Tally: a form builder that doesn’t break the bank and feels as simple as writing a document.");
  const aiQuote = pageQuote("https://tally.so/features", "Generate, edit and fix forms in plain language with Tally AI.");
  const proWorkspaces = pageQuote("https://tally.so/pricing", "Workspaces & folders. Organize forms into workspaces and folders, and manage team access.");
  const proEmail = pageQuote("https://tally.so/pricing", "Custom email domains. Send email notifications from your custom domain.");
  if (
    !confusion || !aiGap || !aiGapAnswer?.run.answer?.includes(aiGapQuote) || !scanClaim || !tier || !businessPrice || gptWrong.length > 0 ||
    !aboutQuote || !aiQuote || !proWorkspaces || !proEmail
  )
    return null;
  const priorityOf = (f: Finding) => (f.priority ? { relevance: f.priority.relevance, impact: f.priority.impact, strength: f.priority.strength } : null);
  const host = (q: PageQuote) => factSourceLabel(q.url);

  const cards: Omit<SampleActionCard, "effort">[] = [
    {
      id: "fix-brand-confusion",
      title: "Gemini described TallyPrime, a different product",
      kind: "brand_confusion",
      outcome: "investigate",
      assistant: "Gemini",
      observedIssue: `Asked about ${brand}'s main features, Gemini also described TallyPrime, an accounting and inventory product with a similar name. This is a mix-up with another brand, not a claim about ${brand}.`,
      evidence: { quote: confusion.quote, attribution: `Gemini answer to: “${confusion.question}”`, citations: confusion.citations },
      priority: priorityOf(confusion),
      destination: "Homepage and About page (tally.so/about), plus Organization structured data",
      contentCheck: contentCheck(
        "stated_clearly",
        `${host(aboutQuote)} already says: “${aboutQuote.text}” The category is on the page, so new wording there alone is unlikely to stop the mix-up.`,
        [aboutQuote],
      ),
      recommendedAction:
        "Make “Tally, the online form builder” explicit on the homepage and the About page, and add Organization structured data (name, URL, logo, description) to tally.so.",
      reason: `The category is already on ${brand}'s website, so this needs a closer look rather than new content. A name that always appears with its category, plus structured data, helps AI assistants tell ${brand} apart from TallyPrime. Seen in 1 of 5 Gemini answers.`,
      facts: [f14],
      drafts: null,
      findingIds: [confusion.id],
      tabLinks: [],
    },
    {
      id: "fix-tally-ai",
      title: `${claudeAiGap ? "Gemini and Claude" : "Gemini"} left out Tally AI when describing ${brand}'s features`,
      kind: "coverage_gap",
      outcome: "correction",
      assistant: claudeAiGap ? "Gemini and Claude" : "Gemini",
      observedIssue: `Asked about ${brand}'s main features, Gemini listed the editor, the free plan, logic, payments and integrations, but not Tally AI, which generates, edits and fixes forms in plain language for free.${claudeAiGap ? " Claude's answer to the same question left Tally AI out too." : ""} A separate Gemini scan went further and said ${brand} has no AI form generation.`,
      evidence: {
        quote: aiGapQuote,
        attribution: `Gemini answer to: “${aiGap.question}”. Its list of ${brand}'s features doesn't mention Tally AI.`,
        citations: aiGap.citations,
      },
      supportingEvidence: {
        label: "Also seen in a separate run (MarCo's Gemini scan, 30 November 2026)",
        quote: scanClaim.quote,
        attribution: `Gemini scan answer to: “${scanClaim.question}”`,
      },
      priority: priorityOf(aiGap),
      destination: "Features page (tally.so/features), the Tally AI section",
      contentCheck: contentCheck(
        "stated_unclearly",
        `${host(aiQuote)} mentions Tally AI only as a short feature item: “${aiQuote.text}” There's no plain sentence saying ${brand} has free AI form generation (checked on ${SITE_CHECKED_ON}).`,
        [aiQuote],
      ),
      recommendedAction: `Add a short, plain statement that ${brand} has free AI form generation (Tally AI) to the features page.`,
      reason: `Buyers comparing form builders often ask about AI features. ${brand}'s website mentions Tally AI only as a list item, and a clear, specific sentence gives AI assistants something accurate to repeat.`,
      facts: [f7],
      drafts: tallyAiDrafts(brand, f7),
      findingIds: [aiGap.id, ...(claudeAiGap ? [claudeAiGap.id] : [])],
      tabLinks: [],
    },
    {
      id: "fix-plan-features",
      title: "Claude got the Business plan wrong: its features and its price",
      kind: "inaccurate",
      outcome: "correction",
      assistant: "Claude",
      observedIssue: `Claude said workspaces and custom email domains are reserved for the Business plan, and in the same answer gave $149 per month as a Business price next to the right one. ${brand}'s website puts both features in Pro; Business adds data retention controls, respondent email verification and 90-day version history. Business costs $89/month, or $890/year.`,
      evidence: { quote: tier.quote, attribution: `Claude answer to: “${tier.question}”`, citations: tier.citations },
      supportingEvidence: { label: "Also in the same answer (partly accurate)", quote: businessPrice.quote, attribution: `Claude answer to: “${businessPrice.question}”` },
      priority: priorityOf(tier),
      destination: "Plans and pricing page (tally.so/pricing)",
      contentCheck: contentCheck(
        "stated_unclearly",
        `${host(proWorkspaces)} lists both under Pro as plan feature items: “${proWorkspaces.text}” and “${proEmail.text}” There's no plain sentence about what each plan adds. SSO isn't mentioned on the page, so that part of Claude's sentence couldn't be checked (checked on ${SITE_CHECKED_ON}).`,
        [proWorkspaces, proEmail],
      ),
      recommendedAction: "Add a short section to the plans and pricing page that says in plain sentences what Pro adds, what Business adds and what Business costs.",
      reason: "Pricing questions matter most to buyers, and Claude moved features to a more expensive plan and quoted a Business price that doesn't match. Each plan's features appear only as list items, so plain sentences give AI assistants clear wording to repeat.",
      facts: [f3, f4, f5],
      drafts: planDrafts(brand, f3, f4, f5, tier.quote),
      findingIds: [tier.id, businessPrice.id],
      tabLinks: [],
    },
    {
      id: "fix-chatgpt",
      title: "ChatGPT: nothing to fix",
      kind: "accurate",
      outcome: "no_correction",
      assistant: "ChatGPT",
      observedIssue: `Every claim we could check matched tally.so (${gptAccurate.length} of ${gptAccurate.length + gptWrong.length}). Nothing to fix.`,
      evidence: null,
      priority: null,
      destination: "None",
      contentCheck: contentCheck("not_applicable", "Nothing to check: every checked claim matched.", []),
      recommendedAction: "No change needed.",
      reason: "Every checked claim matched tally.so, so new content wouldn't fix anything.",
      facts: [],
      drafts: null,
      findingIds: [],
      tabLinks: ["chatgpt"],
    },
  ];
  // Numbered in display order: Fix now, then Look into, then Nothing to fix.
  const order: Record<SampleActionCard["outcome"], number> = { correction: 0, investigate: 1, no_correction: 2 };
  return cards.map((c) => ({ ...c, effort: effortFor(c) })).sort((a, b) => order[a.outcome] - order[b.outcome]);
}

/** finding id -> card, for the "See what to fix" links in the tabs. */
export function fixLinksByFinding(cards: SampleActionCard[]): Record<string, { href: string; title: string }> {
  return Object.fromEntries(cards.flatMap((c) => c.findingIds.map((id) => [id, { href: `#${c.id}`, title: c.title }])));
}

// ---------------------------------------------------------------------------
// Export (Markdown file; nothing is published)
// ---------------------------------------------------------------------------

const OUTCOME_TEXT: Record<ActionOutcome, string> = {
  correction: "Correction recommended",
  investigate: "Further investigation needed",
  no_correction: "No correction recommended",
};
const FORMAT_TEXT: Record<DraftFormat, string> = { page_section: "Page section", faq: "FAQ answer", listing_request: "Listing correction request" };

export function sampleActionsMarkdown(brandName: string, cards: SampleActionCard[]): string {
  const md = (t: string) => t.replace(/([\\`*_{}\[\]()#+!|<>])/g, "\\$1");
  const lines: string[] = [`# What to fix: ${md(brandName)} (sample)`, "", md(SAMPLE_ACTIONS_LABEL), ""];
  cards.forEach((c, i) => {
    lines.push(
      `## ${i + 1}. ${md(c.title)}`,
      "",
      `- Outcome: ${OUTCOME_TEXT[c.outcome]}`,
      `- Assistant: ${md(c.assistant)}`,
      `- Observed issue: ${md(c.observedIssue)}`,
      ...(c.evidence ? [`- Evidence: “${md(c.evidence.quote)}” (${md(c.evidence.attribution)})`] : []),
      ...(c.supportingEvidence ? [`- ${md(c.supportingEvidence.label)}: “${md(c.supportingEvidence.quote)}” (${md(c.supportingEvidence.attribution)})`] : []),
      `- Priority: ${c.priority ? `buyer relevance ${c.priority.relevance}/3, business impact ${c.priority.impact}/3` : "not needed"}`,
      `- Effort: ${c.effort ? c.effort[0].toUpperCase() + c.effort.slice(1) : "none"}`,
      `- Destination: ${md(c.destination)}`,
      `- Content check: ${md(c.contentCheck.label)}. ${md(c.contentCheck.note)}`,
      `- Recommended action: ${md(c.recommendedAction)}`,
      `- Reason: ${md(c.reason)}`,
      "",
    );
    for (const d of c.drafts ?? []) {
      lines.push(`### Draft: ${FORMAT_TEXT[d.format]}`, "", md(SAMPLE_DRAFT_LABEL), "", ...d.text.split(/\n+/).map(md).flatMap((p) => [p, ""]), "Where each sentence comes from:", "");
      for (const k of d.checks) {
        const f = c.facts.find((x) => x.id === k.factId);
        lines.push(`- “${md(k.claimText)}” → ${f ? md(factWithSource(f)) : "not supported"}`);
      }
      lines.push("");
    }
  });
  lines.push("Exported from MarCo's sample report. Read-only: nothing was approved or published.", "");
  return lines.join("\n");
}
