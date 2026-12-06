/**
 * Correction formats on the action card. All three use ONLY confirmed facts and run the same claim
 * checks (lib/drafts.ts checkDraftClaims); approval stays blocked on any unsupported sentence.
 *  - page_section: today's draft (a section for one of the company's own pages).
 *  - faq: a question and a short answer.
 *  - listing_request: a polite message to a third-party site owner, quoting the wrong text and
 *    the confirmed fact with its source. The quote is what an AI assistant said while citing that page.
 * Fixed courtesy lines (the question line, greeting, the quoted wrong text, "Source:" lines and
 * the sign-off) are not claims about the company, so they're skipped by the claim checks, and
 * only in the format that uses them.
 */
import { factSentence } from "@/lib/drafts";
import type { Fact } from "@/lib/types";

export const DRAFT_FORMATS = ["page_section", "faq", "listing_request"] as const;
export type DraftFormat = (typeof DRAFT_FORMATS)[number];

export const FORMAT_LABELS: Record<DraftFormat, string> = {
  page_section: "Page section",
  faq: "FAQ answer",
  listing_request: "Listing correction request",
};

export const FORMAT_HINTS: Record<DraftFormat, string> = {
  page_section: "A short section for one of your own pages.",
  faq: "A question and a short answer for your FAQ page.",
  listing_request: "A polite message to the owner of a third-party site, quoting what it says and your confirmed fact.",
};

const COURTESY = new Set([
  "hello,",
  "hello.",
  "hi,",
  "thank you.",
  "thank you,",
  "thank you for your help.",
  "could you please update your page so it matches?",
  "could you please consider including us?",
  "could you please consider adding it?",
  "best regards,",
  "kind regards,",
]);

const clean = (line: string) => line.trim().replace(/\s+/g, " ");

/** True for a fixed line in this format that isn't a claim about the company. */
export function isStructuralLine(line: string, format: DraftFormat | undefined): boolean {
  const l = clean(line);
  if (!l) return true;
  if (format === "faq") return /^Q:\s.+\?$/.test(l);
  if (format === "listing_request") {
    if (COURTESY.has(l.toLowerCase())) return true;
    if (/^I['’]m writing on behalf of [^.?!]{1,80} about your page that mentions (?:us|tools like ours)\.$/.test(l)) return true;
    if (/^An AI assistant that cited your page said: “[^”]{1,2000}”\.?$/.test(l)) return true;
    if (/^Your page doesn['’]t mention [^.?!]{1,80} yet\.$/.test(l)) return true;
    if (/^Source: https?:\/\/\S+$/.test(l)) return true;
    if (/^The [^.?!]{1,60} team\.?$/.test(l)) return true;
  }
  return false;
}

/** The draft text with its fixed lines removed (what the claim checks read). */
export function claimLines(text: string, format: DraftFormat | undefined): string {
  if (!format || format === "page_section") return text;
  return text
    .replace(/\r/g, "")
    .split("\n")
    .filter((line) => !isStructuralLine(line, format))
    .map((line) => (format === "faq" ? line.replace(/^A:\s*/, "") : line))
    .join("\n");
}

export type FormatInput = {
  brandName: string;
  facts: Pick<Fact, "value" | "sourceUrl">[];
  /** The buyer question the AI was asked (for the FAQ question). */
  question?: string | null;
  /** The AI's wrong words, quoted in a listing correction request (inaccurate findings only). */
  wrongText?: string | null;
};

/** Builds a draft in one format from the given confirmed facts (fixed template, no AI). */
export function formatDraftText(format: DraftFormat, input: FormatInput): string {
  const sentences = input.facts.map((f) => factSentence(input.brandName, f));
  if (format === "faq") {
    const q = clean(input.question ?? "").replace(/[.!?]*$/, "") || `What should buyers know about ${input.brandName}`;
    return `Q: ${q}?\n\nA: ${sentences.join(" ")}`;
  }
  if (format === "listing_request") {
    const wrong = clean(input.wrongText ?? "").replace(/[“”]/g, "\"").replace(/^[-*\d.)\s]+/, "").slice(0, 600);
    const sources = [...new Set(input.facts.map((f) => f.sourceUrl).filter((u): u is string => Boolean(u && /^https?:\/\//.test(u))))];
    return [
      "Hello,",
      "",
      `I'm writing on behalf of ${input.brandName} about your page that mentions ${wrong ? "us" : "tools like ours"}.`,
      wrong ? `An AI assistant that cited your page said: “${wrong}”` : `Your page doesn't mention ${input.brandName} yet.`,
      "",
      ...sentences,
      ...sources.map((u) => `Source: ${u}`),
      "",
      wrong ? "Could you please update your page so it matches?" : "Could you please consider including us?",
      "Thank you for your help.",
      `The ${input.brandName} team`,
    ].join("\n");
  }
  return sentences.join(" ");
}
