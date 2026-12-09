/**
 * Fixed-rule drafts in each correction format, built from ONLY the given confirmed facts (no AI call).
 * Used for the first draft in mock mode or when the AI writer fails, and whenever the customer switches
 * format on an action card. Every format is short and structured (lib/draft-formats.ts):
 *  - Page section: a plain "## " label, then sentences; a list fact or 3+ facts become bullets.
 *  - FAQ answer: a "## " question about the brand (never "What are the best…"), the direct answer first.
 *  - Listing correction request: Subject, greeting, who is writing, the page and what AI said while citing
 *    it, the correct facts as bullets, one "Source:" line per source, one ask, sign-off with placeholders.
 * Each block carries the facts it came from, so every claim is linked to its own facts.
 */
import { claimUnits, WORD_LIMITS, type DraftFormat } from "@/lib/draft-formats";
import { blocksToText, wordCount, type DraftBlock } from "@/lib/draft-markup";
import { factSentence, pieceWithinFact, type ClaimLink } from "@/lib/drafts";
import type { Fact, FindingKind } from "@/lib/types";

type TFact = Pick<Fact, "id" | "value" | "sourceUrl"> & Partial<Pick<Fact, "factType">>;

/** A draft block with the ids of the facts it states (headings and fixed lines have none). */
export type SourcedBlock = DraftBlock & { factIds?: string[] };

export type TemplateInput = {
  brandName: string;
  category?: string | null;
  facts: TFact[];
  /** What the finding was (decides the FAQ question, the listing request's subject and ask). */
  kind?: FindingKind | null;
  /** The one wrong sentence the AI said (inaccurate or partly accurate findings). */
  wrongText?: string | null;
  /** The third-party page the AI cited (never the brand's own site); else "[link to your page]". */
  pageUrl?: string | null;
};

export type TemplateDraft = { text: string; links: ClaimLink[] };

// ---------------------------------------------------------------------------
// Facts as labels, lists and sentences
// ---------------------------------------------------------------------------

/** "Pro adds: a, b, c" -> label "Pro adds" and items; "Tally AI (free): generate…" -> label only. */
export function factParts(value: string): { label: string | null; items: string[] | null; rest: string } {
  const m = /^([^:]{1,40}):\s*(.+)$/.exec(value.trim());
  if (!m) return { label: null, items: null, rest: value.trim() };
  const rest = m[2].trim().replace(/[.;]+$/, "");
  const items = rest
    .split(/,\s*|\s+and\s+(?=[^,]+$)/)
    .map((s) => s.trim())
    .filter(Boolean);
  // A real list: 3+ short items, most of them names of things ("Custom domains", "Slack"), not bare verbs
  // ("generate, edit and fix forms…").
  const isList =
    items.length >= 3 &&
    items.every((i) => i.split(/\s+/).length <= 8 && !/^(or|and|about|billed)\b/i.test(i) && !/[()]/.test(i)) &&
    items.filter((i) => i.split(/\s+/).length >= 2 || /^\p{Lu}/u.test(i)).length >= Math.ceil(items.length / 2);
  return { label: m[1].trim(), items: isList ? items : null, rest };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "a, b and c" (with a comma before "and" when an item has its own "and": "workspaces and folders, and custom CSS"). */
const joinAnd = (items: string[]) =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")}${items.length > 2 && items.some((i) => / and /.test(i)) ? "," : ""} and ${items.at(-1)}`;
/** The label without "(free)" and similar notes: "Tally AI (free)" -> "Tally AI". */
const labelCore = (label: string) => label.replace(/\s*\([^)]*\)\s*/g, " ").trim();
const VERB_LABEL = /\b(adds|includes|supports|offers|integrates with|works with|connects to)$/i;
const MAX_ITEMS = 5;

/** A list fact as one sentence, with at most 5 items: "Tally's Pro plan adds remove branding, … and custom CSS." */
function listSentence(brand: string, label: string, items: string[]): string {
  const shown = items.slice(0, MAX_ITEMS).map((i) => i.charAt(0).toLowerCase() + i.slice(1));
  if (VERB_LABEL.test(label)) return `${factSentence(brand, { value: label }).replace(/\.$/, "")} ${joinAnd(shown)}.`;
  return `${cap(labelCore(label))} include ${joinAnd(shown)}.`;
}

const PLAN = /^(free|starter|basic|pro|plus|team|business|growth|premium|enterprise)$/i;

/** One fact as one sentence (a list fact keeps at most 5 items). */
function sentenceFor(brand: string, f: TFact): string {
  const p = factParts(f.value);
  if (p.label && p.items) return listSentence(brand, p.label, p.items);
  // "Business: $89/month, …" -> "Tally's Business plan costs $89/month, …"
  if (p.label && PLAN.test(p.label) && /^[$€£\d]/.test(p.rest)) return `${possessive(brand)} ${p.label} plan costs ${p.rest}.`;
  // Any other "Label: text" fact stays as written, so nothing is reworded beyond the fact.
  if (p.label) return `${p.label}: ${p.rest}.`;
  return factSentence(brand, f);
}

const possessive = (name: string) => (/s$/i.test(name) ? `${name}'` : `${name}'s`);

const TOPIC: Record<string, string> = {
  pricing: "plans",
  product_feature: "features",
  integration: "integrations",
  use_case: "use cases",
  customer: "customers",
  company: "company details",
  competitor_positioning: "positioning",
  other: "details",
};
const topicOf = (facts: TFact[]) => TOPIC[facts[0]?.factType ?? "other"] ?? "details";

const isWrong = (kind: TemplateInput["kind"]) => kind === "inaccurate" || kind === "partly_accurate";

// ---------------------------------------------------------------------------
// Blocks -> text and claim links
// ---------------------------------------------------------------------------

/**
 * Turns sourced blocks into draft text plus one link per claim. A claim is linked to the facts of the
 * block(s) it comes from (for a lead-in and its bullets, both blocks). When `keep` says a claim strays
 * from those facts, it is left unlinked, so approval stays blocked until the customer fixes it.
 */
export function sourcedBlocksToDraft(
  blocks: SourcedBlock[],
  format: DraftFormat,
  facts: Pick<Fact, "id" | "value">[],
  keep: (claim: string, parts: string[], factIds: string[]) => boolean = () => true,
): TemplateDraft {
  const text = blocksToText(blocks);
  const links: ClaimLink[] = [];
  for (const unit of claimUnits(text, format)) {
    const b = unit.anchor.block;
    let ids = [...new Set([...(blocks[b]?.factIds ?? []), ...(unit.group ? (blocks[b - 1]?.factIds ?? []) : [])])];
    if (ids.length > 1) {
      // A block built from several facts: link each claim only to the facts it states (all of them if unclear).
      const own = ids.filter((id) => {
        const f = facts.find((x) => x.id === id);
        return f && unit.parts.some((p) => pieceWithinFact(p, f));
      });
      if (own.length) ids = own;
    }
    if (ids.length === 0 || !keep(unit.text, unit.parts, ids)) continue;
    links.push({ claimText: unit.text, factId: ids[0], ...(ids.length > 1 ? { factIds: ids } : {}) });
  }
  return { text, links };
}

/** Drops the last fact-bearing pieces until the draft is within its word limit (always keeps one). */
function fitWords(blocks: SourcedBlock[], format: DraftFormat): SourcedBlock[] {
  const out = blocks.map((b) => (b.type === "bullets" ? { ...b, items: [...b.items] } : b.type === "paragraph" ? { ...b, lines: [...b.lines] } : { ...b }));
  const limit = WORD_LIMITS[format];
  for (let guard = 0; guard < 40 && wordCount(blocksToText(out)) > limit; guard++) {
    const i = out.findLastIndex((b) => b.factIds?.length && (b.type === "bullets" ? b.items.length > 1 : true));
    if (i < 0) break;
    const b = out[i];
    if (b.type === "bullets" && b.items.length > 2) b.items.pop();
    else if (out.filter((x) => x.factIds?.length).length > 1) {
      out.splice(i, 1);
      // A lead-in left without its bullets goes too.
      const prev = out[i - 1];
      if (prev?.type === "paragraph" && prev.lines.at(-1)?.endsWith(":") && out[i]?.type !== "bullets") out.splice(i - 1, 1);
    } else break;
  }
  return out;
}

/** The facts as body blocks: list facts as a lead-in + bullets, 3+ sentence facts as bullets, else a paragraph. */
function bodyBlocks(brand: string, facts: TFact[], maxLists = Infinity, bulletSentences = true): SourcedBlock[] {
  const blocks: SourcedBlock[] = [];
  const allLists = facts.filter((f) => factParts(f.value).items);
  // Beyond maxLists, list facts are written as sentences instead of bullets.
  const lists = allLists.length > maxLists ? [] : allLists;
  const plain = facts.filter((f) => !lists.includes(f));
  if (plain.length >= 3 && bulletSentences) {
    blocks.push({ type: "bullets", items: plain.map((f) => sentenceFor(brand, f)), factIds: plain.map((f) => f.id) });
  } else if (plain.length) {
    blocks.push({ type: "paragraph", lines: [plain.map((f) => sentenceFor(brand, f)).join(" ")], factIds: plain.map((f) => f.id) });
  }
  for (const f of lists) {
    const p = factParts(f.value);
    blocks.push({ type: "paragraph", lines: [`${cap(p.label!)}:`], factIds: [f.id] });
    blocks.push({ type: "bullets", items: p.items!.slice(0, MAX_ITEMS).map(cap), factIds: [f.id] });
  }
  return blocks;
}

// ---------------------------------------------------------------------------
// Formats
// ---------------------------------------------------------------------------

/** A plain label for a page section: no numbers, no claims. */
export function sectionHeading(input: TemplateInput): string {
  const { facts, brandName, kind } = input;
  if (kind === "visibility_gap") return `About ${brandName}`;
  const labels = facts.map((f) => factParts(f.value).label);
  if (facts.length && facts.every((f) => f.factType === "pricing")) {
    return labels.some((l) => l && /\b(adds|includes)$/i.test(l)) ? "What each paid plan adds" : "Plans and pricing";
  }
  if (facts.length === 1 && labels[0] && !/\d/.test(labels[0])) return labelCore(labels[0]);
  const byType: Record<string, string> = {
    product_feature: "Features",
    integration: "Integrations",
    use_case: "Who it's for",
    customer: "Customers",
    company: `About ${brandName}`,
    competitor_positioning: `How ${brandName} compares`,
    pricing: "Plans and pricing",
  };
  return byType[facts[0]?.factType ?? ""] ?? `About ${brandName}`;
}

export function pageSectionBlocks(input: TemplateInput): SourcedBlock[] {
  return fitWords([{ type: "heading", text: sectionHeading(input) }, ...bodyBlocks(input.brandName, input.facts)], "page_section");
}

/** The FAQ question: names the brand and asks about the fact, never "What are the best…". */
export function faqQuestion(input: TemplateInput): { question: string; yesNo: boolean } {
  const { brandName: b, facts, kind } = input;
  if (kind === "visibility_gap" || facts.length === 0) return { question: `What is ${b} used for?`, yesNo: false };
  const labels = facts.map((f) => factParts(f.value).label);
  if (facts.every((f) => f.factType === "pricing")) {
    return labels.some((l) => l && /\b(adds|includes)$/i.test(l)) ? { question: `What's in each ${b} plan?`, yesNo: false } : { question: `How much does ${b} cost?`, yesNo: false };
  }
  const label = facts.length === 1 && labels[0] && !factParts(facts[0].value).items ? labelCore(labels[0]) : null;
  if (label && !/\d/.test(label)) {
    if (label.toLowerCase().includes(b.toLowerCase())) return { question: `What is ${label}?`, yesNo: false };
    if (facts[0].factType === "product_feature" || facts[0].factType === "integration") {
      const thing = /^[A-Z][a-z]+(?:\s|$)/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label;
      return { question: `Does ${b} have ${thing}?`, yesNo: true };
    }
  }
  const byType: Record<string, string> = {
    integration: `What does ${b} integrate with?`,
    use_case: `Who is ${b} for?`,
    customer: `Who uses ${b}?`,
    company: `What is ${b}?`,
    competitor_positioning: `How is ${b} different from other tools?`,
    product_feature: `What can you do with ${b}?`,
  };
  return { question: byType[facts[0].factType ?? ""] ?? `What should buyers know about ${b}?`, yesNo: false };
}

export function faqBlocks(input: TemplateInput): SourcedBlock[] {
  const { question, yesNo } = faqQuestion(input);
  const body = bodyBlocks(input.brandName, input.facts, 1, false);
  // The direct answer comes first: "Yes." for a yes/no question, else the first sentence answers it.
  if (yesNo && body[0]?.type === "paragraph") body[0] = { ...body[0], lines: [`Yes. ${body[0].lines[0]}`] };
  if (body[0]?.type === "paragraph") {
    // At most 3 sentences in the answer paragraph.
    const pieces = body[0].lines[0].split(/(?<=\.)\s+/);
    body[0] = { ...body[0], lines: [pieces.slice(0, yesNo ? 4 : 3).join(" ")] };
  }
  return fitWords([{ type: "heading", text: question }, ...body], "faq");
}

/** One short wrong sentence for the quote: plain text, at most 25 words. */
export function shortQuote(text: string): string {
  const t = text
    .replace(/\*\*|__|`/g, "")
    .replace(/^[\s>*\-•\d.)]+/, "")
    .replace(/[“”]/g, "\"")
    .replace(/\s+/g, " ")
    .trim();
  const words = t.split(" ");
  return words.length <= 25 ? t : `${words.slice(0, 25).join(" ").replace(/[,;:]$/, "")}…`;
}

function safePage(url: string | null | undefined): string {
  if (!url) return "[link to your page]";
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : "[link to your page]";
  } catch {
    return "[link to your page]";
  }
}

export function listingBlocks(input: TemplateInput): SourcedBlock[] {
  const { brandName: b, facts, kind } = input;
  const topic = topicOf(facts);
  const wrong = isWrong(kind) && input.wrongText ? shortQuote(input.wrongText) : null;
  const link = safePage(input.pageUrl);
  const single = facts.length === 1 ? factParts(facts[0].value).label : null;
  const missing = single && !/\d/.test(single) ? labelCore(single) : `${possessive(b)} ${topic}`;
  const cat = input.category?.trim() && !/[.?!\d]/.test(input.category) ? input.category.trim().toLowerCase() : null;
  // "form builder" -> "form builders"; "manufacturing operations software" stays as it is.
  const about = cat ? (/(er|or|tool|app|platform|system|solution|service|crm|board)$/i.test(cat) ? `${cat}s` : cat) : "tools like ours";
  const subject = wrong
    ? `Subject: A correction about ${possessive(b)} ${topic}`
    : kind === "visibility_gap"
      ? `Subject: Including ${b} on your page about ${about}`
      : `Subject: Adding ${missing} to your page about ${b}`;
  const intro = wrong
    ? `I'm [Your name] from ${b}. An AI assistant cited your page (${link}) and said: “${wrong}”`
    : kind === "visibility_gap"
      ? `I'm [Your name] from ${b}. Your page about ${about} (${link}) is cited by AI assistants, which didn't mention ${b} in their answers.`
      : `I'm [Your name] from ${b}. Your page about ${about} (${link}) is cited by AI assistants, which didn't mention ${missing} when describing ${b}.`;
  const sources = [...new Set(facts.map((f) => f.sourceUrl).filter((u): u is string => Boolean(u && /^https?:\/\//.test(u))))];
  const build = (shown: TFact[]): SourcedBlock[] => [
    { type: "paragraph", lines: [subject] },
    { type: "paragraph", lines: ["Hi [Name],"] },
    { type: "paragraph", lines: [intro] },
    ...(wrong ? [{ type: "paragraph" as const, lines: [`Here's what ${possessive(b)} ${topic} include today:`] }] : []),
    { type: "bullets", items: shown.map((f) => sentenceFor(b, f)), factIds: shown.map((f) => f.id) },
    ...(sources.length ? [{ type: "paragraph" as const, lines: sources.map((u) => `Source: ${u}`) }] : []),
    { type: "paragraph", lines: [wrong ? "Could you update your page to match?" : kind === "visibility_gap" ? "Could you consider including us?" : "Could you consider adding it?"] },
    { type: "paragraph", lines: ["Thanks,", "[Your name]", `[Role], ${b}`] },
  ];
  let shown = facts;
  while (shown.length > 1 && wordCount(blocksToText(build(shown))) > WORD_LIMITS.listing_request) shown = shown.slice(0, -1);
  return build(shown);
}

export function templateBlocks(format: DraftFormat, input: TemplateInput): SourcedBlock[] {
  if (format === "faq") return faqBlocks(input);
  if (format === "listing_request") return listingBlocks(input);
  return pageSectionBlocks(input);
}

/** A draft in one format from the given confirmed facts (fixed template, no AI), with its claim links. */
export function templateFormatDraft(format: DraftFormat, input: TemplateInput): TemplateDraft {
  return sourcedBlocksToDraft(templateBlocks(format, input), format, input.facts);
}
