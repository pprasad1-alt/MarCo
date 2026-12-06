/**
 * "What to fix" on the Tally sample report (/sample/tally): action cards built from the sample's
 * saved findings and facts, with MarCo's normal rules (lib/priority.ts) and the fixed template
 * writer (lib/draft-formats.ts). No AI call of any kind: every quote is taken word for word from the
 * saved answers, every draft sentence is claim-checked against the verified facts.
 *
 * The facts were verified on tally.so but not confirmed by Tally. For this read-only sample the
 * drafts treat F4, F5 and F7 as checked facts, and the section says so in its label.
 * Nothing here can be approved, published or saved.
 */
import scan from "@/fixtures/samples/tally-scan-answers.json";
import { checkDraftClaims } from "@/lib/drafts";
import { DRAFT_FORMATS, formatDraftText, type DraftFormat } from "@/lib/draft-formats";
import { CONTENT_CHECK_LABELS, FACT_TYPE_FOCUS } from "@/lib/findings";
import { buyerRelevance, businessImpact, effortFor, evidenceStrength, type Effort } from "@/lib/priority";
import type { Finding } from "@/lib/results";
import type { SampleReport } from "@/lib/samples";
import type { ActionOutcome, ClaimCheck, ContentCheckResult, EvidenceStrength, Fact, FindingKind, RawCitation } from "@/lib/types";

export const SAMPLE_ACTIONS_LABEL = "Sample: action cards built from manually collected answers. Facts verified on tally.so, not confirmed by Tally.";

/** Where the website wording for cards 2 and 3 was checked (read by hand, no AI). */
const SITE_CHECKED_ON = "6 December 2026";

export type SampleDraft = { format: DraftFormat; text: string; checks: ClaimCheck[] };

export type SampleActionCard = {
  /** Anchor id on the page, e.g. "fix-brand-confusion". */
  id: string;
  title: string;
  /** Finding type: sets the card's tint, edge and badge. */
  kind: FindingKind;
  potential: boolean;
  outcome: ActionOutcome;
  assistant: string;
  observedIssue: string;
  evidence: { quote: string; attribution: string; citations: RawCitation[] };
  priority: { relevance: 1 | 2 | 3; impact: 1 | 2 | 3; strength: EvidenceStrength } | null;
  effort: Effort | null;
  destination: string;
  contentCheck: { result: ContentCheckResult; label: string; note: string };
  recommendedAction: string;
  reason: string;
  /** The facts this card relies on (id + value + source). */
  facts: Pick<Fact, "id" | "value" | "sourceUrl">[];
  /** Cards 2 and 3 only: one draft per correction format. */
  drafts: SampleDraft[] | null;
  /** Findings in the assistant tabs that link to this card. */
  findingIds: string[];
  /** Assistant tabs that link to this card from their section heading (no single finding). */
  tabLinks: string[];
};

function contentCheck(result: ContentCheckResult, note: string) {
  return { result, label: CONTENT_CHECK_LABELS[result], note };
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

function draftsFor(brandName: string, facts: Fact[], question: string, wrongText: string): SampleDraft[] {
  return DRAFT_FORMATS.map((format) => {
    const text = formatDraftText(format, { brandName, facts, question, wrongText });
    return { format, text, checks: checkDraftClaims(text, facts, [], format) };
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

  // Facts verified on tally.so (not confirmed by Tally); treated as checked facts for these drafts only.
  const fact = (id: string): Fact | null => {
    const f = sample.facts.find((x) => x.id.toLowerCase() === id.toLowerCase());
    return f
      ? { id: f.id.toUpperCase(), brandId: `sample-${sample.slug}`, factType: f.factType, value: f.value, sourceUrl: f.sourceUrl, confirmed: true, version: 1, confirmedAt: null }
      : null;
  };
  const f4 = fact("f4");
  const f5 = fact("f5");
  const f7 = fact("f7");
  const f14 = fact("f14");
  if (!f4 || !f5 || !f7 || !f14) return null;

  // 1. Gemini app: TallyPrime brand confusion.
  const confusion = find(gemini, (f) => f.kind === "brand_confusion" && /TallyPrime/.test(f.quote));
  // 2. Gemini scan: "doesn't offer native AI form generation" (linked from the Gemini tab's Tally AI gap).
  const scanClaim = scanAiClaim();
  const aiGap = find(gemini, (f) => f.kind === "coverage_gap" && f.factId === "f7");
  // 3. Claude: Pro features placed in the Business plan.
  const tier = find(claude, (f) => f.kind === "inaccurate" && /workspaces, custom email domains/.test(f.quote));
  // 4. ChatGPT: every checked claim matched.
  const gptFindings = findingsOf(chatgpt);
  const gptAccurate = gptFindings.filter((f) => f.kind === "accurate");
  const gptInaccurate = gptFindings.filter((f) => f.kind === "inaccurate");
  const gptUnchecked = gptFindings.filter((f) => f.kind === "unverifiable");
  const gptExample = gptAccurate.find((f) => /^Pro: \$24\/month/.test(f.quote));
  if (!confusion || !scanClaim || !aiGap || !tier || !gptExample || gptInaccurate.length > 0) return null;

  const cards: Omit<SampleActionCard, "effort">[] = [
    {
      id: "fix-brand-confusion",
      title: "Gemini described TallyPrime, a different product",
      kind: "brand_confusion",
      potential: true,
      outcome: "investigate",
      assistant: "Gemini",
      observedIssue: `Asked about ${brand}'s main features, Gemini also described TallyPrime, an accounting and inventory product with a similar name. This is potential brand confusion, not a claim about ${brand}.`,
      evidence: { quote: confusion.quote, attribution: `Gemini answer to: “${confusion.question}”`, citations: confusion.citations },
      priority: confusion.priority ? { relevance: confusion.priority.relevance, impact: confusion.priority.impact, strength: confusion.priority.strength } : null,
      destination: "Homepage and About page (tally.so/about), plus Organization structured data",
      contentCheck: contentCheck(
        "stated_clearly",
        `Your About page says “${f14.value}” (${f14.sourceUrl}). New wording there alone is unlikely to stop the mix-up.`,
      ),
      recommendedAction:
        "Make “Tally, the online form builder” explicit on the homepage and the About page, and add Organization structured data (name, URL, logo, description) to tally.so.",
      reason:
        "The fact is already on your site, so this needs a closer look rather than new content. A name that always appears with its category, plus structured data, helps AI assistants tell Tally apart from TallyPrime. Seen in 1 of 5 Gemini answers.",
      facts: [f14],
      drafts: null,
      findingIds: [confusion.id],
      tabLinks: [],
    },
    {
      id: "fix-tally-ai",
      title: "Gemini scan said Tally has no AI form generation",
      kind: "inaccurate",
      potential: true,
      outcome: "correction",
      assistant: "Gemini (MarCo's Gemini scan, 30 November 2026)",
      observedIssue: `MarCo's Gemini scan said ${brand} doesn't offer native AI form generation. Fact ${f7.id} says Tally AI generates, edits and fixes forms in plain language, for free.`,
      evidence: { quote: scanClaim.quote, attribution: `Gemini scan answer to: “${scanClaim.question}”`, citations: [] },
      priority: {
        relevance: buyerRelevance("inaccurate", FACT_TYPE_FOCUS[f7.factType]),
        impact: businessImpact("inaccurate", FACT_TYPE_FOCUS[f7.factType]),
        strength: evidenceStrength({ occurrences: 1, needsFact: true, confirmedFact: false, cited: false }),
      },
      destination: "Features page (tally.so/features), the Tally AI section",
      contentCheck: contentCheck(
        "stated_unclearly",
        `tally.so/features lists Tally AI as a short feature item, not in a plain sentence about AI form generation (checked on ${SITE_CHECKED_ON}).`,
      ),
      recommendedAction: `Add a short, plain statement that ${brand} has free AI form generation (Tally AI) to the features page.`,
      reason: `The scan contradicted fact ${f7.id}. Your site mentions Tally AI only as a list item, and a clear, specific sentence gives AI assistants something accurate to repeat. The Gemini app also left Tally AI out of its features answer.`,
      facts: [f7],
      drafts: draftsFor(brand, [f7], `Does ${brand} offer AI form generation?`, scanClaim.quote),
      findingIds: [aiGap.id],
      tabLinks: [],
    },
    {
      id: "fix-plan-features",
      title: "Claude placed Pro features in the Business plan",
      kind: "inaccurate",
      potential: true,
      outcome: "correction",
      assistant: "Claude",
      observedIssue: `Claude said workspaces and custom email domains are reserved for the Business plan. Facts ${f4.id} and ${f5.id} put both in Pro; Business adds data retention controls, respondent email verification and 90-day version history.`,
      evidence: { quote: tier.quote, attribution: `Claude answer to: “${tier.question}”`, citations: tier.citations },
      priority: tier.priority ? { relevance: tier.priority.relevance, impact: tier.priority.impact, strength: tier.priority.strength } : null,
      destination: "Plans and pricing page (tally.so/pricing)",
      contentCheck: contentCheck(
        "stated_unclearly",
        `tally.so/pricing lists workspaces and custom email domains under Pro in a plan feature list, not in a plain sentence. SSO isn't mentioned on the page, so that part of Claude's sentence couldn't be checked (checked on ${SITE_CHECKED_ON}).`,
      ),
      recommendedAction: "Add a short section to the plans and pricing page that says in plain sentences what Pro adds and what Business adds.",
      reason: `Pricing questions matter most to buyers, and Claude moved features to a more expensive plan. Each plan's features appear only as list items, so plain sentences based on ${f4.id} and ${f5.id} give assistants clear wording to repeat.`,
      facts: [f4, f5],
      drafts: draftsFor(brand, [f4, f5], `What does each paid ${brand} plan add?`, tier.quote),
      findingIds: [tier.id],
      tabLinks: [],
    },
    {
      id: "fix-chatgpt",
      title: "ChatGPT: nothing to correct",
      kind: "accurate",
      potential: true,
      outcome: "no_correction",
      assistant: "ChatGPT",
      observedIssue: `Every ChatGPT claim MarCo could check matched the verified facts (${gptAccurate.length} of ${gptAccurate.length + gptInaccurate.length}). ${gptUnchecked.length} other claims couldn't be checked against the facts, which isn't an error.`,
      evidence: { quote: gptExample.quote, attribution: `ChatGPT answer to: “${gptExample.question}”`, citations: gptExample.citations },
      priority: null,
      destination: "None",
      contentCheck: contentCheck("not_applicable", "Nothing to check: every checked claim matched."),
      recommendedAction: "No change. MarCo doesn't suggest a correction for ChatGPT's answers.",
      reason: "Every checked claim matched the verified facts, so new content wouldn't fix anything. Claims that couldn't be checked are not errors.",
      facts: [],
      drafts: null,
      findingIds: [],
      tabLinks: ["chatgpt"],
    },
  ];
  return cards.map((c) => ({ ...c, effort: effortFor(c) }));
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
      `- Evidence: “${md(c.evidence.quote)}” (${md(c.evidence.attribution)})`,
      `- Priority: ${c.priority ? `buyer relevance ${c.priority.relevance}/3, business impact ${c.priority.impact}/3, evidence ${c.priority.strength}` : "not needed"}`,
      `- Effort: ${c.effort ? c.effort[0].toUpperCase() + c.effort.slice(1) : "none"}`,
      `- Destination: ${md(c.destination)}`,
      `- Content check: ${md(c.contentCheck.label)}. ${md(c.contentCheck.note)}`,
      `- Recommended action: ${md(c.recommendedAction)}`,
      `- Reason: ${md(c.reason)}`,
      "",
    );
    for (const d of c.drafts ?? []) {
      lines.push(`### Draft: ${FORMAT_TEXT[d.format]}`, "", ...d.text.split(/\n+/).map(md).flatMap((p) => [p, ""]), "Where each sentence comes from:", "");
      for (const k of d.checks) {
        const f = c.facts.find((x) => x.id === k.factId);
        lines.push(`- “${md(k.claimText)}” → ${f ? `fact ${f.id}: ${md(f.value)} (${f.sourceUrl})` : "not supported"}`);
      }
      lines.push("");
    }
  });
  lines.push("Exported from MarCo's sample report. Read-only: nothing was approved or published.", "");
  return lines.join("\n");
}
