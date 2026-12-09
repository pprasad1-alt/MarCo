/**
 * Draft claim checks (CLAUDE.md: "Every drafted claim links to a confirmed fact
 * or source; block approval otherwise").
 *
 * Every claim in a draft is checked (lib/draft-formats.ts claimUnits: each sentence, or a lead-in line
 * plus its bullets as one claim; headings and fixed lines aren't claims). A claim is supported when:
 *  - it states a CONFIRMED fact (found automatically), or
 *  - the customer linked it to a confirmed fact or to an http(s) source.
 * Every number in a claim linked to facts must appear in those facts, even when linked by hand.
 * A fact the founder added WITHOUT a source supports a sentence only once the founder
 * ticks "I confirm this myself (no public source)" for it, or links a source instead.
 * Anything else blocks approval.
 *
 * Pure functions: used by the editor (live feedback) and the server (final check).
 */
import { claimUnits, type ClaimUnit, type DraftFormat } from "@/lib/draft-formats";
import type { ClaimCheck, Fact } from "@/lib/types";

/** A manual link the customer added for one sentence. */
export type ClaimLink = {
  claimText: string;
  factId?: string | null;
  /** All the facts a claim is linked to (a lead-in and its bullets can rely on more than one). */
  factIds?: string[];
  sourceUrl?: string | null;
  confirmedByYou?: boolean;
};

export function splitSentences(text: string): string[] {
  return text
    .replace(/\r/g, "")
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+/))
    .map((s) => s.trim())
    .filter((s) => /[\p{L}\p{N}]/u.test(s));
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[“”"’']/g, "")
    .replace(/[^\p{L}\p{N}$.,\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP = new Set(["with", "from", "that", "this", "your", "their", "have", "about", "into", "than", "more", "every", "built"]);

function stem(w: string): string {
  return w.replace(/(ing|ed|es|s)$/, "");
}

/** Numbers like 5, 50, 1,200, $8, 2019. */
function numbersIn(s: string): string[] {
  return (s.match(/\d[\d,]*(\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, ""));
}

function significantTokens(s: string): string[] {
  return normalize(s)
    .split(" ")
    .map((w) => w.replace(/[.,$]/g, ""))
    .filter((w) => /^\d+$/.test(w) || (w.length >= 4 && !STOP.has(w)))
    .map(stem);
}

/** Does this sentence state this fact? Conservative: every number must match the fact. */
export function sentenceMatchesFact(sentence: string, fact: Pick<Fact, "value">): boolean {
  const s = normalize(sentence);
  const v = normalize(fact.value);
  if (s.includes(v)) return true;
  const factNums = new Set(numbersIn(fact.value));
  if (numbersIn(sentence).some((n) => !factNums.has(n))) return false; // a number the fact doesn't contain
  const sentenceTokens = new Set(significantTokens(sentence));
  const factTokens = significantTokens(fact.value);
  if (factTokens.length === 0) return false;
  const hits = factTokens.filter((t) => sentenceTokens.has(t)).length;
  return hits / factTokens.length >= 0.7;
}

function isHttpUrl(u: string | null | undefined): u is string {
  if (!u) return false;
  try {
    const url = new URL(u);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** Does this piece stay within one fact? Every number from the fact and most of its words. */
export function pieceWithinFact(piece: string, fact: Pick<Fact, "value">): boolean {
  if (sentenceMatchesFact(piece, fact)) return true;
  const factNums = new Set(numbersIn(fact.value));
  if (numbersIn(piece).some((n) => !factNums.has(n))) return false;
  const tokens = significantTokens(piece);
  if (tokens.length === 0) return false;
  const factTokens = new Set(significantTokens(fact.value));
  return tokens.filter((t) => factTokens.has(t)).length / tokens.length >= 0.6;
}

/** Every number in a claim must appear in the facts it is linked to. */
export function numbersWithinFacts(claim: string, linked: Pick<Fact, "value">[]): boolean {
  const allowed = new Set(linked.flatMap((f) => numbersIn(f.value)));
  return numbersIn(claim).every((n) => allowed.has(n));
}

/**
 * The facts a lead-in and its bullets rely on, found automatically: every part (the lead-in and each
 * bullet) must stay within one confirmed fact. A lead-in with no meaningful words of its own ("Pro adds")
 * needs no fact. Null when any part doesn't.
 */
function groupFacts(unit: ClaimUnit, confirmed: Fact[]): Fact[] | null {
  const used: Fact[] = [];
  for (const [i, part] of unit.parts.entries()) {
    if (i === 0 && significantTokens(part).length === 0 && numbersIn(part).length === 0) continue;
    const fact = [...confirmed].sort((a, b) => Number(!a.sourceUrl) - Number(!b.sourceUrl)).find((f) => pieceWithinFact(part, f));
    if (!fact) return null;
    if (!used.includes(fact)) used.push(fact);
  }
  return used.length ? used : null;
}

/** Checks every claim of a draft (lib/draft-formats.ts claimUnits) against confirmed facts and manual links. */
export function checkDraftClaims(text: string, facts: Fact[], links: ClaimLink[] = [], format?: DraftFormat): ClaimCheck[] {
  const confirmed = facts.filter((f) => f.confirmed && !f.rejected);
  // FAQ questions, headings, greetings, the quoted AI words and sign-offs aren't claims (lib/draft-formats.ts).
  return claimUnits(text, format).map((unit): ClaimCheck => {
    const claimText = unit.text;
    const link = links.find((l) => l.claimText === claimText);
    const fromFacts = (linked: Fact[]): ClaimCheck => {
      const ids = linked.map((f) => f.id);
      const many = ids.length > 1 ? { factIds: ids } : {};
      // Every number must come from the linked facts, even when the customer linked it by hand.
      if (!numbersWithinFacts(claimText, linked)) return { claimText, factId: ids[0], ...many, sourceUrl: null, supported: false };
      const unsourced = linked.some((f) => !f.sourceUrl);
      const sourceUrl = linked.find((f) => f.sourceUrl)?.sourceUrl ?? null;
      if (!unsourced) return { claimText, factId: ids[0], ...many, sourceUrl, supported: true };
      // Founder's own fact with no public source: only with their explicit confirmation.
      return link?.confirmedByYou
        ? { claimText, factId: ids[0], ...many, sourceUrl, supported: true, confirmedByYou: true }
        : { claimText, factId: ids[0], ...many, sourceUrl, supported: false, needsAcknowledgement: true };
    };
    if (isHttpUrl(link?.sourceUrl)) return { claimText, factId: link?.factId ?? null, sourceUrl: link!.sourceUrl!, supported: true };
    const linkedIds = link?.factIds?.length ? link.factIds : link?.factId ? [link.factId] : [];
    if (linkedIds.length) {
      const linked = linkedIds.map((id) => confirmed.find((f) => f.id === id)).filter((f): f is Fact => Boolean(f));
      if (linked.length === linkedIds.length) return fromFacts(linked);
    }
    if (unit.group) {
      const found = groupFacts(unit, confirmed);
      return found ? fromFacts(found) : { claimText, factId: null, sourceUrl: null, supported: false };
    }
    // Prefer a sourced fact when several match.
    const matches = confirmed.filter((f) => sentenceMatchesFact(claimText, f)).sort((a, b) => Number(!a.sourceUrl) - Number(!b.sourceUrl));
    if (matches[0]) return fromFacts([matches[0]]);
    return { claimText, factId: null, sourceUrl: null, supported: false };
  });
}

/**
 * Turns a fact into a plain sentence about the brand. The fallback when the AI draft writer
 * isn't available, and the wording of one-line recommendations.
 *  - verb-led facts: "Replaces whiteboards…" -> "Kira replaces whiteboards…"
 *  - noun phrases with their own verb: "AI-powered Manufacturing Intelligence finds…" -> "Kira's AI-powered…"
 *  - participles: "Built for…", "Supported by…" -> "Kira is built for…"; "Founded in…" -> "Kira was founded in…"
 *  - plain noun phrases: "Built-in time tracking…" -> "Kira offers built-in time tracking…"
 * Acronyms and capitalised names are never lowercased ("AI-powered", "SQDIP", "Pharma").
 */
export function factSentence(brandName: string, fact: Pick<Fact, "value">): string {
  const v = fact.value.trim().replace(/[.;:]+$/, "");
  const words = v.split(/\s+/);
  const first = words[0] ?? "";
  const second = (words[1] ?? "").toLowerCase();
  // Lowercase the first word only when it's an ordinary capitalised word (not "AI-powered", "SQDIP", "NVIDIA").
  // The brand's own name (e.g. "Tally AI …") keeps its capital too.
  const ordinary = /^[A-Z][a-z]+(?:-[a-z]+)*$/.test(first) && first.toLowerCase() !== brandName.trim().toLowerCase();
  const rest = ordinary ? first.charAt(0).toLowerCase() + v.slice(1) : v;
  const w = first.toLowerCase();
  const possessive = `${brandName}'s`;

  if (w === "founded") return `${brandName} was ${rest}.`;
  // Participles: "Built for…", "Used by…", "Designed to…", "Supported by…" (but not "Built-in …").
  if (!first.includes("-") && (/^[a-z]+ed$/.test(w) || /^(built|made|run|known|used)$/.test(w))) return `${brandName} is ${rest}.`;
  // Plans: "Team plan costs $8…" -> "Kira's Team plan costs $8…"; "Pro adds: …" -> "Tally's Pro plan adds: …"
  // (plan names keep their capital).
  if (/^(team|business|starter|pro|enterprise|growth)$/.test(w) && /\bcosts?\b/i.test(v)) return `${possessive} ${v}.`;
  if (/^(team|business|starter|pro|enterprise|growth|free)$/.test(w) && /^(adds|includes):?$/i.test(second)) return `${possessive} ${first} plan ${words.slice(1).join(" ")}.`;
  if (/^(free)$/.test(w)) return `${brandName} has a ${rest}.`;
  // Verb-led: "Replaces…", "Tracks…", "Helps…", "Integrates…" (a plural noun followed by a verb, like
  // "Integrations include…", is a noun phrase instead).
  const nounThenVerb = /^(include|includes|are|is|cover|covers|support|supports|work|works|connect|connects|range|start|starts)$/.test(second);
  if (ordinary && /[a-z]s$/.test(w) && !/ss$/.test(w) && !nounThenVerb) return `${brandName} ${rest}.`;
  // A noun phrase with its own verb: "AI-powered Manufacturing Intelligence finds…" -> possessive.
  const VERB = /^(finds|helps|lets|gives|tracks|captures|replaces|is|are|has|have|supports|includes|include|integrates|works|connects|costs|cost|runs|shows|turns|automates|answers|detects|guides|builds|keeps|makes|sends|syncs|uses|offers|provides|covers)$/i;
  if (words.slice(1).some((x) => VERB.test(x.replace(/[,.;:]$/, "")))) return `${possessive} ${rest}.`;
  return `${brandName} offers ${rest}.`;
}
