/**
 * Plain findings: every finding answers three questions, in order.
 *   1. What AI said: one sentence, word for word (an omission shows the question and what was left out).
 *   2. What the website says: the one fact that matters, in one short line, with its page.
 *   3. The problem, in one plain sentence.
 * Built from the saved results by fixed rules (no AI call). The quote is never rewritten: when a saved
 * quote has several sentences, the one sentence that carries the problem is taken from it as written.
 */
import { factSourceLabel } from "@/lib/findings";
import { namesFromLayout } from "@/lib/named-brands";
import { mentionsBrand } from "@/lib/prompts";
import type { Finding } from "@/lib/results";
import type { FindingKind, FocusArea, RawCitation } from "@/lib/types";

export type PlainPoint = {
  findingId: string | null;
  kind: FindingKind;
  /** The problem in one plain sentence. */
  problem: string;
  ai:
    | { type: "quote"; quote: string; assistant: string; question: string; citations: RawCitation[] }
    | { type: "omission"; assistant: string; question: string; missing: string; namedInstead?: string[]; citations?: RawCitation[] };
  /** The one fact that matters, with its page; null when no fact is involved (e.g. not mentioned at all). */
  website: { page: string; href: string | null; text: string } | null;
};

/** Who the text is about: "you" on the owner's own report, the company's name on public pages. */
export type Voice = { company?: string };

const you = (v: Voice) => v.company ?? "you";
const your = (v: Voice) => (v.company ? (/s$/i.test(v.company) ? `${v.company}'` : `${v.company}'s`) : "your");

const TOPIC: Record<FocusArea, string> = {
  pricing_plans: "pricing",
  product_features: "features",
  integrations: "integrations",
  comparisons_alternatives: "how {you} compare",
  use_cases_customers: "who {you} serve",
  company_credibility: "company details",
};
function topic(area: FocusArea, v: Voice): string {
  const t = TOPIC[area].replace("{you}", you(v));
  // "your pricing", "Tally's features"; "how you compare" reads on its own.
  return /^(how|who) /.test(t) ? (v.company ? t.replace(/ (compare|serve)$/, (m) => (m === " compare" ? " compares" : " serves")) : t) : `${your(v)} ${t}`;
}

/** Split text into sentences, keeping each exactly as written (list lines count as sentences). */
export function sentencesOf(text: string): string[] {
  return text
    .split(/\n+/)
    .flatMap((line) => line.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) ?? [line])
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

const words = (t: string) => new Set((t.toLowerCase().match(/[\p{L}\p{N}$]+/gu) ?? []).filter((w) => w.length >= 3));
const numbers = (t: string) => t.match(/\$?\d[\d,.]*/g)?.map((n) => n.replace(/[.,]$/, "")) ?? [];

/**
 * The one sentence of a quote that carries the problem, word for word: the sentence sharing the most
 * numbers, then words, with the fact. A one-sentence quote comes back unchanged.
 */
export function problemSentence(quote: string, fact?: string | null): string {
  const parts = sentencesOf(quote);
  if (parts.length <= 1) return quote.trim();
  if (!fact) return parts[0];
  const fw = words(fact);
  const fn = new Set(numbers(fact));
  const score = (s: string) => numbers(s).filter((n) => fn.has(n)).length * 10 + numbers(s).length * 2 + [...words(s)].filter((w) => fw.has(w)).length;
  return parts.reduce((best, s) => (score(s) > score(best) ? s : best), parts[0]);
}

/**
 * The fact in one short line. A long "Label: a, b, c, …" list keeps only the items the AI's quote
 * talks about (or the first three); anything else long is cut at a word with "…". Never reworded.
 */
export function shortFact(value: string, quote = ""): string {
  const v = value.trim().replace(/\.$/, "");
  if (v.length <= 90) return v;
  const list = v.match(/^([^:]{2,40}):\s*(.+)$/);
  if (list) {
    const items = list[2].split(/,\s*/).map((s) => s.trim()).filter(Boolean);
    const q = quote.toLowerCase();
    const qw = words(quote);
    // Items the quote names word for word, plus items whose first word the quote uses ("workspaces" for
    // "workspaces and folders") unless that word only repeats a matched item's ("custom" in "custom domains").
    const head = (it: string) => it.toLowerCase().split(/\s+/)[0];
    const exact = items.filter((it) => q.includes(it.toLowerCase()));
    const taken = new Set(exact.map(head));
    const hits = items.filter((it) => exact.includes(it) || (head(it).length >= 4 && qw.has(head(it)) && !taken.has(head(it))));
    const keep = (hits.length ? hits : items).slice(0, 3);
    return `${list[1]}: ${keep.join(", ")}${keep.length < items.length ? ", …" : ""}`;
  }
  const cut = v.slice(0, 88);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 40 ? cut.lastIndexOf(" ") : 88)}…`;
}

/** The thing a coverage gap left out, short enough for a sentence: "Tally AI (free): …" -> "Tally AI". */
export function missingThing(fact: string): string | null {
  const head = fact.split(/:\s/)[0].replace(/\s*\([^)]*\)\s*$/, "").trim();
  if (head !== fact && head.length >= 2 && head.length <= 40) return head;
  return fact.length <= 60 ? fact.replace(/\.$/, "") : null;
}

/** A name that contains the brand's name, from a brand-confusion quote ("TallyPrime"). */
export function otherName(quote: string, brand: string): string | null {
  const esc = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return quote.match(new RegExp(`\\b(${esc}[\\p{L}\\p{N}]+)`, "u"))?.[1] ?? null;
}

/** "Built-in time tracking" -> "built-in time tracking"; names stay as written ("Tally AI", "Slack", "FlowOps"). */
function lowerFirst(s: string, brand = ""): string {
  const [first, second = ""] = s.split(/\s+/);
  if (!/^[A-Z][a-z-]+$/.test(first) || first.toLowerCase() === brand.toLowerCase().split(/\s+/)[0]) return s;
  if (!second || /^[A-Z]/.test(second)) return s;
  return s[0].toLowerCase() + s.slice(1);
}

/** "10 users", "$12": a number with the word after it (if any), as written. */
function figures(t: string): { n: string; unit: string }[] {
  return [...t.matchAll(/(\$?\d[\d,.]*)(?:\s+([a-z]+))?/g)].map((m) => ({ n: m[1].replace(/[.,]$/, ""), unit: m[2] ?? "" }));
}

/**
 * "it said 10 users, not 5 users": when the quote has exactly one figure the fact doesn't, and the
 * fact exactly one the quote doesn't, with the same unit (or both prices). Otherwise null.
 */
export function wrongFigure(quote: string, fact: string): string | null {
  const q = figures(quote);
  const f = figures(fact);
  const qOnly = q.filter((x) => !f.some((y) => y.n === x.n));
  const fOnly = f.filter((y) => !q.some((x) => x.n === y.n));
  if (qOnly.length !== 1 || fOnly.length !== 1) return null;
  const [a, b] = [qOnly[0], fOnly[0]];
  if (a.n.startsWith("$") && b.n.startsWith("$")) return `it said ${a.n}, not ${b.n}`;
  if (a.unit && a.unit === b.unit) return `it said ${a.n} ${a.unit}, not ${b.n} ${b.unit}`;
  return null;
}

function website(fact: { value: string; sourceUrl?: string | null } | null | undefined, quote: string): PlainPoint["website"] {
  if (!fact) return null;
  return { page: factSourceLabel(fact.sourceUrl) ?? "", href: fact.sourceUrl ?? null, text: shortFact(fact.value, quote) };
}

export type FindingInput = Pick<Finding, "id" | "kind" | "quote" | "question" | "focusArea" | "citations" | "fact" | "namedInstead" | "needsVerification">;

/** A finding in plain words. `brand` is the company's name (used to spot a same-name product). */
export function plainFromFinding(f: FindingInput, opts: { assistant: string; brand: string } & Voice): PlainPoint {
  const a = opts.assistant;
  const v: Voice = { company: opts.company };
  const quote = problemSentence(f.quote, f.fact?.value);
  const said: PlainPoint["ai"] = { type: "quote", quote, assistant: a, question: f.question, citations: f.citations };
  const t = topic(f.focusArea, v);
  switch (f.kind) {
    case "inaccurate": {
      const wrong = f.fact ? wrongFigure(quote, f.fact.value) : null;
      return { findingId: f.id, kind: f.kind, problem: wrong ? `${a} got ${t} wrong: ${wrong}.` : `${a} got ${t} wrong.`, ai: said, website: website(f.fact, quote) };
    }
    case "partly_accurate":
      return { findingId: f.id, kind: f.kind, problem: `${a} got part of ${t} wrong.`, ai: said, website: website(f.fact, quote) };
    case "coverage_gap": {
      const thing = f.fact ? missingThing(f.fact.value) : null;
      return {
        findingId: f.id,
        kind: f.kind,
        problem: thing ? `${a} didn't mention ${lowerFirst(thing, opts.brand)}.` : `${a} left out something ${your(v)} website says.`,
        ai: { type: "omission", assistant: a, question: f.question, missing: thing ?? (f.fact ? shortFact(f.fact.value) : "a fact from the website") },
        website: website(f.fact, ""),
      };
    }
    case "visibility_gap":
      return {
        findingId: f.id,
        kind: f.kind,
        problem: `${a} didn't name ${you(v)} when a buyer asked.`,
        ai: {
          type: "omission",
          assistant: a,
          question: f.question,
          missing: opts.brand,
          // The brands the answer named instead (each appears in the answer).
          namedInstead: f.namedInstead?.length ? f.namedInstead : namesFromLayout(f.quote).filter((n) => mentionsBrand(f.quote, n)).slice(0, 6),
          citations: f.citations,
        },
        website: null,
      };
    case "brand_confusion": {
      const other = otherName(f.quote, opts.brand);
      return {
        findingId: f.id,
        kind: f.kind,
        problem: other ? `${a} described a different product: ${other}.` : `${a} described a different product with ${your(v)} name.`,
        ai: said,
        website: website(f.fact, quote),
      };
    }
    case "unverifiable":
      return {
        findingId: f.id,
        kind: f.kind,
        problem: f.needsVerification ? `${a} gave a figure that needs a person's check.` : `${a} said something ${your(v)} website doesn't cover.`,
        ai: said,
        website: website(f.fact, quote),
      };
    default:
      return { findingId: f.id, kind: f.kind, problem: `${a}'s answer matched ${your(v)} website.`, ai: said, website: website(f.fact, quote) };
  }
}

const WRONG_MATTERS: Record<FocusArea, string> = {
  pricing_plans: "A buyer comparing plans may get the wrong price for {you}.",
  product_features: "A buyer may get the wrong idea of what {your} product does.",
  integrations: "A buyer may think {you} don't work with the tools they use.",
  comparisons_alternatives: "A buyer comparing options may rule {you} out for the wrong reason.",
  use_cases_customers: "A buyer may think {you} aren't built for them.",
  company_credibility: "A buyer may trust {you} less because of a wrong company detail.",
};

/** Why it matters: one sentence about the buyer, specific to the finding. */
export function whyItMatters(p: PlainPoint, area: FocusArea, v: Voice): string {
  const fill = (s: string) =>
    s
      .replace(/\{you\} (don't|aren't)/g, (_m, verb) => (v.company ? `${v.company} ${verb === "don't" ? "doesn't" : "isn't"}` : `you ${verb}`))
      .replace(/\{you\}/g, you(v))
      .replace(/\{your\}/g, your(v));
  switch (p.kind) {
    case "inaccurate":
    case "partly_accurate":
      return fill(WRONG_MATTERS[area]);
    case "coverage_gap":
      return p.ai.type === "omission" && p.ai.missing.length <= 40
        ? `A buyer asking this question won't hear about ${lowerFirst(p.ai.missing, v.company)}.`
        : fill("A buyer asking this question won't hear something {your} website says.");
    case "visibility_gap": {
      const named = p.ai.type === "omission" ? (p.ai.namedInstead ?? []).slice(0, 2) : [];
      return named.length ? fill(`A buyer asking this question sees ${named.join(" and ")}, not {you}.`) : fill("A buyer asking this question doesn't see {you} at all.");
    }
    case "brand_confusion": {
      const other = p.problem.match(/: (\S+)\.$/)?.[1];
      return fill(`A buyer may mix {you} up with ${other ?? "a different product"} and skip {you}.`);
    }
    case "unverifiable":
      return fill("A buyer may believe something {you} haven't confirmed.").replace(/^(.*) (\S+) haven't/, (m, pre, who) => (v.company ? `${pre} ${who} hasn't` : m));
    default:
      return "Nothing for a buyer to get wrong here.";
  }
}
