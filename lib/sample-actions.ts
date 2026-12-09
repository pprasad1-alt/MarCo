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
import { groupChecksByFact } from "@/lib/claim-groups";
import type { PlainPoint } from "@/lib/plain-finding";
import { checkDraftClaims, type ClaimLink } from "@/lib/drafts";
import { claimUnits, DRAFT_FORMATS, type DraftFormat } from "@/lib/draft-formats";
import { draftBodyMarkdown } from "@/lib/export";
import { contentCheckLabel, factSourceLabel, factWithSource } from "@/lib/findings";
import { effortFor, type Effort } from "@/lib/priority";
import type { Finding } from "@/lib/results";
import type { SampleReport } from "@/lib/samples";
import type { ActionOutcome, ClaimCheck, ContentCheckResult, EvidenceStrength, Fact, FindingKind } from "@/lib/types";

import { SAMPLE_ACTIONS_LABEL, SAMPLE_DRAFT_LABEL } from "@/lib/sample-labels";

export { SAMPLE_ACTIONS_LABEL, SAMPLE_DRAFT_LABEL };

/** When the tally.so wording behind the content checks was read (by hand, no AI). */
const SITE_CHECKED_ON = pages.checkedOn;

export type SampleDraft = { format: DraftFormat; text: string; checks: ClaimCheck[] };

/** A quote from a stored tally.so page, word for word. */
export type PageQuote = { text: string; url: string };

export type { PlainPoint };

export type SampleActionCard = {
  /** Anchor id on the page, e.g. "fix-brand-confusion". */
  id: string;
  /** The plain problem. */
  title: string;
  /** Finding type: sets the card's edge and badge. Matches the finding the card links from. */
  kind: FindingKind;
  outcome: ActionOutcome;
  assistant: string;
  /** "AI said / Your website says" pairs (empty on the "nothing to fix" card). */
  points: PlainPoint[];
  /** One line for the "nothing to fix" card. */
  observedIssue: string;
  /** More evidence from a different run (in "More details"). */
  supportingEvidence?: { label: string; quote: string; attribution: string };
  priority: { relevance: 1 | 2 | 3; impact: 1 | 2 | 3; strength: EvidenceStrength } | null;
  effort: Effort | null;
  destination: string;
  contentCheck: { result: ContentCheckResult; label: string; note: string; quotes: PageQuote[] };
  /** The fix: one sentence, what to do and where. */
  recommendedAction: string;
  /** Why it matters: one sentence about the buyer, specific to this finding. */
  reason: string;
  /** This card's line in the summary box (null: not summarised). */
  summaryLine: string | null;
  /** The facts this card relies on (value + source; ids are internal and never shown). */
  facts: Pick<Fact, "id" | "value" | "sourceUrl">[];
  /** Correction cards only: one hand-written draft per correction format. */
  drafts: SampleDraft[] | null;
  /** Findings in the assistant tabs that link to this card. */
  findingIds: string[];
  /** Assistant tabs that link to this card from their section heading (no single finding). */
  tabLinks: string[];
  /** The plain version of each linked finding, for its Top findings card. */
  findingPoints: PlainPoint[];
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
 * Hand-written drafts: each format's text, and the facts each claim relies on, in the order the claims
 * appear (lib/draft-formats.ts claimUnits: a lead-in and its bullets are one claim; a short FAQ opener
 * goes with the next sentence). Headings, the FAQ question, Subject, greeting, "I'm [Your name] from
 * Tally.", the line quoting the AI, "Source:" lines, the ask and sign-off aren't claims.
 */
type WrittenDraft = { text: string; claims: string[][] };

function draftsFrom(facts: Fact[], written: Record<DraftFormat, WrittenDraft>): SampleDraft[] {
  return DRAFT_FORMATS.map((format) => {
    const { text, claims } = written[format];
    const units = claimUnits(text, format);
    if (units.length !== claims.length) throw new Error(`Sample ${format} draft has ${units.length} claims, expected ${claims.length}.`);
    const claimLinks: ClaimLink[] = units.map((u, i) => ({ claimText: u.text, factId: claims[i][0], ...(claims[i].length > 1 ? { factIds: claims[i] } : {}) }));
    return { format, text, checks: checkDraftClaims(text, facts, claimLinks, format) };
  });
}

const signOff = (brand: string) => ["Thanks,", "[Your name]", `[Role], ${brand}`].join("\n");

function tallyAiDrafts(brand: string, f7: Fact): SampleDraft[] {
  return draftsFrom([f7], {
    page_section: {
      text: [
        "## Tally AI",
        "",
        "Describe the form you want in plain language, and Tally AI builds it. You can also ask it to edit or fix an existing form. Tally AI is free.",
      ].join("\n"),
      claims: [[f7.id], [f7.id], [f7.id]],
    },
    faq: {
      text: [`## Does ${brand} have AI form generation?`, "", "Yes. Tally AI generates, edits and fixes forms from plain-language instructions, and it's free."].join("\n"),
      claims: [[f7.id]],
    },
    listing_request: {
      text: [
        `Subject: Adding Tally AI to your page about ${brand}`,
        "",
        "Hi [Name],",
        "",
        `I'm [Your name] from ${brand}. Your page about form builders ([link to your page]) is cited by AI assistants, which didn't mention Tally AI when describing ${brand}.`,
        "",
        "- Tally AI generates, edits and fixes forms from plain-language instructions.",
        "- It's free.",
        "",
        `Source: ${f7.sourceUrl}`,
        "",
        "Could you consider adding it?",
        "",
        signOff(brand),
      ].join("\n"),
      claims: [[f7.id], [f7.id]],
    },
  });
}

function planDrafts(brand: string, f3: Fact, f4: Fact, f5: Fact, wrong: string): SampleDraft[] {
  const sources = [...new Set([f3.sourceUrl, f4.sourceUrl, f5.sourceUrl].filter(Boolean))];
  return draftsFrom([f3, f4, f5], {
    page_section: {
      text: [
        "## What each paid plan adds",
        "",
        "Pro adds:",
        "",
        "- Workspaces and folders",
        "- Custom email domains",
        "- Custom domains",
        "- Branding removal",
        "- Unlimited team members",
        "",
        "Business costs $89/month, or $890/year, and adds:",
        "",
        "- Submission data retention controls",
        "- Respondent email verification",
        "- 90-day version history",
      ].join("\n"),
      claims: [[f4.id], [f3.id, f5.id]],
    },
    faq: {
      text: [
        `## Are workspaces and custom email domains in ${brand} Pro or Business?`,
        "",
        "They're in Pro. Pro also adds custom domains, branding removal and unlimited team members. Business costs $89/month, or $890/year, and adds data retention controls, respondent email verification and 90-day version history.",
      ].join("\n"),
      claims: [[f4.id], [f3.id, f5.id]],
    },
    listing_request: {
      text: [
        `Subject: A correction about ${brand}'s plans`,
        "",
        "Hi [Name],",
        "",
        `I'm [Your name] from ${brand}. An AI assistant cited your page ([link to your page]) and said: “${wrong}”`,
        "",
        `Here's what ${brand}'s plans include today:`,
        "",
        `- Workspaces and custom email domains are part of ${brand} Pro.`,
        `- ${brand} Business costs $89/month, or $890/year, and adds submission data retention controls, respondent email verification and 90-day version history.`,
        "",
        ...sources.map((u) => `Source: ${u}`),
        "",
        "Could you update your page to match?",
        "",
        signOff(brand),
      ].join("\n"),
      claims: [[f4.id], [f3.id, f5.id]],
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
  const f2 = fact("f2");
  const f3 = fact("f3");
  const f4 = fact("f4");
  const f5 = fact("f5");
  const f7 = fact("f7");
  const f14 = fact("f14");
  if (!f2 || !f3 || !f4 || !f5 || !f7 || !f14) return null;

  // 1. Gemini app: TallyPrime brand confusion.
  const confusion = find(gemini, (f) => f.kind === "brand_confusion" && /TallyPrime/.test(f.quote));
  // 2. Gemini app: left Tally AI out of its features answer (Q5). The scan's claim is extra evidence from a separate run.
  const aiGap = find(gemini, (f) => f.kind === "coverage_gap" && f.factId === "f7");
  const aiGapAnswer = aiGap ? answerOf(gemini, "q5") : undefined;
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
    !confusion || !aiGap || !aiGapAnswer || !scanClaim || !tier || !businessPrice || gptWrong.length > 0 ||
    !aboutQuote || !aiQuote || !proWorkspaces || !proEmail
  )
    return null;
  const priorityOf = (f: Finding) => (f.priority ? { relevance: f.priority.relevance, impact: f.priority.impact, strength: f.priority.strength } : null);
  const host = (q: PageQuote) => factSourceLabel(q.url);
  const site = (f: Fact, text: string): NonNullable<PlainPoint["website"]> => ({ page: factSourceLabel(f.sourceUrl) ?? "", href: f.sourceUrl, text });
  const said = (assistant: string, f: Finding): PlainPoint["ai"] => ({ type: "quote", quote: f.quote, assistant, question: f.question, citations: f.citations });
  const leftOut = (assistant: string, f: Finding): PlainPoint["ai"] => ({ type: "omission", assistant, question: f.question, missing: "Tally AI" });

  // The plain version of each finding (Top findings cards). Problems are written by hand; their
  // numbers and words are checked against the quote and the facts in tests/sample-plain.test.ts.
  const confusionPoint: PlainPoint = {
    findingId: confusion.id,
    kind: "brand_confusion",
    problem: "Gemini described a different company: TallyPrime, an accounting app.",
    ai: said("Gemini", confusion),
    website: site(f14, f14.value),
  };
  const aiWebsite = site(f7, f7.value);
  const geminiAiPoint: PlainPoint = { findingId: aiGap.id, kind: "coverage_gap", problem: "Gemini didn't mention Tally AI.", ai: leftOut("Gemini", aiGap), website: aiWebsite };
  const claudeAiPoint: PlainPoint | null = claudeAiGap
    ? { findingId: claudeAiGap.id, kind: "coverage_gap", problem: "Claude didn't mention Tally AI.", ai: leftOut("Claude", claudeAiGap), website: aiWebsite }
    : null;
  const tierPoint: PlainPoint = {
    findingId: tier.id,
    kind: "inaccurate",
    problem: "Claude put Pro features in the Business plan.",
    ai: said("Claude", tier),
    website: site(f4, "Pro adds workspaces and folders, and custom email domains"),
  };
  const pricePoint: PlainPoint = {
    findingId: businessPrice.id,
    kind: "partly_accurate",
    problem: "Claude gave three different Business prices. Only $89 is right.",
    ai: said("Claude", businessPrice),
    website: site(f3, "Business: $89/month, or $890/year"),
  };
  const both = claudeAiGap ? "Gemini and Claude" : "Gemini";
  // How many times Pro's price Business costs, from the facts (for the buyer sentence).
  const monthly = (f: Fact) => Number(f.value.match(/\$(\d+)\/month/)?.[1] ?? NaN);
  const times = Math.round(monthly(f3) / monthly(f2));
  const timesWords: Record<number, string> = { 2: "twice", 3: "3 times", 4: "4 times", 5: "5 times" };

  const cards: Omit<SampleActionCard, "effort">[] = [
    {
      id: "fix-plan-features",
      title: "Claude puts Pro features in the Business plan and quotes the wrong price",
      kind: "inaccurate",
      outcome: "correction",
      assistant: "Claude",
      points: [tierPoint, pricePoint],
      observedIssue: `Claude said workspaces and custom email domains are reserved for the Business plan, and gave three different Business prices ($89, $149 and $74) where only $89 is right. ${brand}'s website puts both features in Pro.`,
      priority: priorityOf(tier),
      destination: "Plans and pricing page (tally.so/pricing)",
      contentCheck: contentCheck(
        "stated_unclearly",
        `${host(proWorkspaces)} lists both under Pro as plan feature items: “${proWorkspaces.text}” and “${proEmail.text}” There's no plain sentence about what each plan adds. SSO isn't mentioned on the page, so that part of Claude's sentence couldn't be checked (checked on ${SITE_CHECKED_ON}).`,
        [proWorkspaces, proEmail],
      ),
      recommendedAction: "Add 3 plain sentences to tally.so/pricing saying what Pro adds, what Business adds and what Business costs.",
      reason: timesWords[times]
        ? `A buyer comparing plans may think they need Business, at about ${timesWords[times]} the price of Pro.`
        : "A buyer comparing plans may think they need Business, the more expensive plan.",
      summaryLine: "Claude got the Business plan wrong (features and price).",
      facts: [f3, f4, f5],
      drafts: planDrafts(brand, f3, f4, f5, tier.quote),
      findingIds: [tier.id, businessPrice.id],
      tabLinks: [],
      findingPoints: [tierPoint, pricePoint],
    },
    {
      id: "fix-tally-ai",
      title: `${both} didn't mention Tally AI`,
      kind: "coverage_gap",
      outcome: "correction",
      assistant: both,
      points: [
        {
          findingId: null,
          kind: "coverage_gap",
          problem: `${both} didn't mention Tally AI.`,
          ai: { type: "omission", assistant: both, question: aiGap.question, missing: "Tally AI" },
          website: aiWebsite,
        },
      ],
      observedIssue: `Asked about ${brand}'s main features, ${both} didn't mention Tally AI.`,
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
      recommendedAction: "Add 3 short sentences to the Tally AI section of tally.so/features saying Tally AI is free and generates, edits and fixes forms from plain language.",
      reason: `A buyer looking for a form builder with AI may rule ${brand} out.`,
      summaryLine: `${both} didn't mention Tally AI.`,
      facts: [f7],
      drafts: tallyAiDrafts(brand, f7),
      findingIds: [aiGap.id, ...(claudeAiGap ? [claudeAiGap.id] : [])],
      tabLinks: [],
      findingPoints: [geminiAiPoint, ...(claudeAiPoint ? [claudeAiPoint] : [])],
    },
    {
      id: "fix-brand-confusion",
      title: "Gemini described a different company: TallyPrime, an accounting app",
      kind: "brand_confusion",
      outcome: "investigate",
      assistant: "Gemini",
      points: [confusionPoint],
      observedIssue: `Asked about ${brand}'s main features, Gemini also described TallyPrime, an accounting and inventory product with a similar name.`,
      priority: priorityOf(confusion),
      destination: "The sources Gemini cited, and Organization structured data on tally.so",
      contentCheck: contentCheck(
        "stated_clearly",
        `${host(aboutQuote)} already says: “${aboutQuote.text}” The category is on the page, so new wording there alone is unlikely to stop the mix-up.`,
        [aboutQuote],
      ),
      // The website already states the fact clearly: investigate, never "write new content".
      recommendedAction: `${brand}'s website already says this. Next step: check the sources AI used and add Organization structured data so AI can tell ${brand} from TallyPrime.`,
      reason: `A buyer may think ${brand} is accounting software and skip it when looking for a form builder.`,
      summaryLine: `Gemini mixed ${brand} up with TallyPrime, a different company.`,
      facts: [f14],
      drafts: null,
      findingIds: [confusion.id],
      tabLinks: [],
      findingPoints: [confusionPoint],
    },
    {
      id: "fix-chatgpt",
      title: "ChatGPT: nothing to fix",
      kind: "accurate",
      outcome: "no_correction",
      assistant: "ChatGPT",
      points: [],
      observedIssue: `Every claim we could check matched tally.so (${gptAccurate.length} of ${gptAccurate.length + gptWrong.length}). Nothing to fix.`,
      priority: null,
      destination: "None",
      contentCheck: contentCheck("not_applicable", "Nothing to check: every checked claim matched.", []),
      recommendedAction: "No change needed.",
      reason: "Every checked claim matched tally.so, so new content wouldn't fix anything.",
      summaryLine: null,
      facts: [],
      drafts: null,
      findingIds: [],
      tabLinks: ["chatgpt"],
      findingPoints: [],
    },
  ];
  // Fix now, then Look into, then Nothing to fix; inside each group, highest buyer relevance + business impact first.
  const order: Record<SampleActionCard["outcome"], number> = { correction: 0, investigate: 1, no_correction: 2 };
  const weight = (c: Omit<SampleActionCard, "effort">) => (c.priority ? c.priority.relevance + c.priority.impact : 0);
  return cards
    .map((c, i) => ({ c, i }))
    .sort((a, b) => order[a.c.outcome] - order[b.c.outcome] || weight(b.c) - weight(a.c) || a.i - b.i)
    .map(({ c }) => ({ ...c, effort: effortFor(c) }));
}

/** finding id -> its plain version and card, for the Top findings cards. */
export function plainFindingsById(cards: SampleActionCard[]): Record<string, { point: PlainPoint; href: string }> {
  return Object.fromEntries(cards.flatMap((c) => c.findingPoints.filter((p) => p.findingId).map((p) => [p.findingId!, { point: p, href: `#${c.id}` }])));
}

/**
 * The sample summary in plain words, one finding per line: who named the company unprompted, then
 * each card's line, highest priority first. Null when the cards aren't built.
 */
export function sampleSummaryLines(report: SampleReport, cards: SampleActionCard[]): string[] {
  const brand = report.sample.company.name;
  const lines: string[] = [];
  const mentions = report.assistants.map((a) => a.results.competitors.find((c) => c.isBrand)).map((r) => ({ count: r?.count ?? 0, total: r?.total ?? 0 }));
  const n = report.assistants.length;
  if (mentions.length && mentions.every((m) => m.total > 0 && m.count === m.total)) {
    lines.push(`${n === 3 ? "All three" : `All ${n}`} AI assistants recommended ${brand} when buyers didn't name it.`);
  } else if (mentions.every((m) => m.total > 0)) {
    lines.push(`${brand} was named in ${report.assistants.map((a, i) => `${mentions[i].count} of ${mentions[i].total} ${a.label} answers`).join(", ")} to questions that don't name it.`);
  }
  const weight = (c: SampleActionCard) => (c.priority ? c.priority.relevance + c.priority.impact : 0);
  const ranked = cards.filter((c) => c.summaryLine).map((c, i) => ({ c, i })).sort((a, b) => weight(b.c) - weight(a.c) || a.i - b.i);
  for (const { c } of ranked) lines.push(c.summaryLine!);
  return lines;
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
    const said = c.points.flatMap((p) => [
      p.ai.type === "quote"
        ? `- AI said (${md(p.ai.assistant)}): “${md(p.ai.quote)}”`
        : `- AI said: Asked “${md(p.ai.question)}”. ${md(p.ai.assistant)} didn't mention: ${md(p.ai.missing)}.`,
      ...(p.website ? [`- Your website says: ${md(p.website.page)}: ${md(p.website.text)}`] : []),
    ]);
    lines.push(
      `## ${i + 1}. ${md(c.title)}`,
      "",
      `- Outcome: ${OUTCOME_TEXT[c.outcome]}`,
      ...(c.points.length ? said : [`- ${md(c.observedIssue)}`]),
      ...(c.outcome === "no_correction" ? [] : [`- The fix: ${md(c.recommendedAction)}`, `- Why it matters: ${md(c.reason)}`]),
      "",
      "More details:",
      "",
      `- Content check: ${md(c.contentCheck.label)}. ${md(c.contentCheck.note)}`,
      `- Priority: ${c.priority ? `buyer relevance ${c.priority.relevance}/3, business impact ${c.priority.impact}/3` : "not needed"}`,
      `- Effort: ${c.effort ? c.effort[0].toUpperCase() + c.effort.slice(1) : "none"}`,
      ...(c.supportingEvidence ? [`- ${md(c.supportingEvidence.label)}: “${md(c.supportingEvidence.quote)}” (${md(c.supportingEvidence.attribution)})`] : []),
      "",
    );
    for (const d of c.drafts ?? []) {
      // The draft's own "## " heading sits under this "### Draft" heading, so it becomes "#### ".
      const body = draftBodyMarkdown(d.text).replace(/^## /gm, "#### ");
      lines.push(`### Draft: ${FORMAT_TEXT[d.format]}`, "", md(SAMPLE_DRAFT_LABEL), "", body, "", "Where each claim comes from:", "");
      for (const g of groupChecksByFact(d.checks)) {
        const f = c.facts.find((x) => x.id === g.factId);
        lines.push(`- ${f ? md(factWithSource(f)) : "Not linked to a fact"}`, ...g.claims.map((t) => `  - “${md(t)}”`));
      }
      lines.push("");
    }
  });
  lines.push("Exported from MarCo's sample report. Read-only: nothing was approved or published.", "");
  return lines.join("\n");
}
