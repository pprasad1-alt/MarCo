/**
 * Correction formats on the action card, and how a draft is read for the claim checks.
 * All three formats use ONLY confirmed facts and run the same claim checks (lib/drafts.ts
 * checkDraftClaims); approval stays blocked on any unsupported claim.
 *  - page_section: a "## " heading, short sentences, bullets for 3 or more items (about 80 words).
 *  - faq: a "## " question naming the brand and a short answer that starts with the direct answer (about 60 words).
 *  - listing_request: a short message to a third-party site the AI cited (about 120 words).
 * The templates that build them live in lib/draft-templates.ts (server only); this file is safe for the browser.
 *
 * Claims: each sentence is a claim, except
 *  - a lead-in line ending in ":" plus the short bullets under it, checked as ONE claim ("Pro adds: …");
 *  - a very short direct answer at the start of an FAQ answer ("Yes.", "They're in Pro."), checked
 *    together with the sentence after it;
 *  - structural lines, which aren't claims about the company: headings and the FAQ question (only when
 *    they hold no numbers or boasts), and in a listing request the Subject, greeting, "I'm [Your name]
 *    from X.", the line saying what an AI assistant said while citing the page, "Source:" lines, the ask,
 *    sign-off and placeholder lines ("[Your name]", "[Role], Tally").
 */
import { linePieces, parseDraft, plainLine } from "@/lib/draft-markup";

export const DRAFT_FORMATS = ["page_section", "faq", "listing_request"] as const;
export type DraftFormat = (typeof DRAFT_FORMATS)[number];

export const FORMAT_LABELS: Record<DraftFormat, string> = {
  page_section: "Page section",
  faq: "FAQ answer",
  listing_request: "Listing correction request",
};

export const FORMAT_HINTS: Record<DraftFormat, string> = {
  page_section: "A short section with a heading for one of your own pages.",
  faq: "A question about your company and a short, direct answer for your FAQ page.",
  listing_request: "A short message to a third-party site an AI assistant cited, with the correct facts and their source.",
};

/** Word limits per format (the drafts aim to stay under them; tests check the samples and templates). */
export const WORD_LIMITS: Record<DraftFormat, number> = { page_section: 80, faq: 60, listing_request: 120 };

/** Rankings and boasts: a heading or question holding one of these is checked as a claim. */
export const BOAST = /#\s?1\b|\bno\.?\s?1\b|\bnumber one\b|\b(best|leading|top|fastest|only|first|largest|world[- ]class|unrivall?ed|unmatched|award[- ]winning|most)\b/i;

const clean = (line: string) => plainLine(line).trim().replace(/\s+/g, " ");
const noClaimWords = (l: string) => !/\d/.test(l) && !BOAST.test(l);

const LINK = String.raw`\((?:\[link to your page\]|https?:\/\/\S+)\)`;
const INTRO = String.raw`I['’]m \[Your name\] from [^.?!\n]{1,80}\.`;
const QUOTED = String.raw`An AI assistant cited your page ${LINK} and said: [“"][^\n]{1,600}[”"]\.?`;
const OMITTED = String.raw`Your page about [^.?!\n]{1,80} ${LINK} is cited by AI assistants, which didn['’]t mention [^.?!\n]{1,80} (?:when describing [^.?!\n]{1,80}|in their answers?)\.`;
const LISTING_LINES = [
  new RegExp(String.raw`^${INTRO}(?: (?:${QUOTED}|${OMITTED}))?$`),
  new RegExp(String.raw`^(?:${QUOTED}|${OMITTED})$`),
  /^(?:Hi|Hello|Dear) (?:\[Name\]|there)?,?$/i,
  /^(?:Hi|Hello),$/i,
  /^Here['’]s what [^.?!\n\d]{1,80}:$/,
  /^Source: https?:\/\/\S+$/,
  /^Could you (?:please )?(?:update your page (?:to match|so it matches)|consider adding (?:it|them|us)|consider including us)\?$/i,
  /^(?:Thanks|Thank you|Thank you for your help|Best regards|Kind regards|Best)[,.]?$/i,
  // Placeholder-only lines: "[Your name]", "[Role], Tally".
  /^\[[^\]\n]{1,30}\](?:, [^.?!\n\d]{1,60})?$/,
  // Older listing requests (before structured drafts).
  /^I['’]m writing on behalf of [^.?!]{1,80} about your page that mentions (?:us|tools like ours)\.$/,
  /^An AI assistant that cited your page said: “[^”]{1,2000}”\.?$/,
  /^Your page doesn['’]t mention [^.?!]{1,80} yet\.$/,
  /^The [^.?!\d]{1,60} team\.?$/,
];

/** True for a fixed line in this format that isn't a claim about the company. */
export function isStructuralLine(line: string, format: DraftFormat | undefined): boolean {
  const l = clean(line);
  if (!l) return true;
  if (format === "faq" && /^Q:\s.+\?$/.test(l)) return noClaimWords(l) && l.split(" ").length <= 25;
  if (format === "listing_request") {
    if (/^Subject: .{3,120}$/.test(l)) return noClaimWords(l);
    return LISTING_LINES.some((re) => re.test(l));
  }
  return false;
}

/** A heading is structural when it is a plain label or question (no numbers, no boasts, short). */
function structuralHeading(text: string): boolean {
  const t = clean(text);
  return noClaimWords(t) && t.split(" ").length <= 25;
}

/** Where a claim's tick goes on screen: after a sentence in a paragraph line, or after a bullet. */
export type ClaimAnchor = { block: number; line: number; piece: number } | { block: number; item: number };

export type ClaimUnit = {
  /** The claim as checked and shown ("Pro adds: Workspaces and folders, Custom domains" for a lead-in and its bullets). */
  text: string;
  /** A lead-in line and its bullets, checked as one claim. */
  group: boolean;
  /** The parts of a group (lead-in without its colon, then each bullet); a sentence has one part. */
  parts: string[];
  anchor: ClaimAnchor;
};

const isSentence = (item: string) => /[.!?]["”’)]?$/.test(item.trim());
const hasLetters = (s: string) => /[\p{L}\p{N}]/u.test(s);

/** Every claim in a draft, in order. The claim checks, the editor and the ticks all use this. */
export function claimUnits(text: string, format: DraftFormat | undefined): ClaimUnit[] {
  const blocks = parseDraft(text);
  const units: ClaimUnit[] = [];
  let faqOpener: { text: string; done: boolean } | null = format === "faq" ? { text: "", done: false } : null;
  blocks.forEach((b, bi) => {
    if (b.type === "heading") {
      if (!structuralHeading(b.text)) units.push({ text: clean(b.text), group: false, parts: [clean(b.text)], anchor: { block: bi, line: 0, piece: 0 } });
      return;
    }
    if (b.type === "bullets") {
      const prev = blocks[bi - 1];
      const leadLine = prev?.type === "paragraph" ? clean(prev.lines.at(-1) ?? "") : "";
      const leadPieces = linePieces(leadLine);
      const lead = leadPieces.at(-1) ?? "";
      const fragments = b.items.some((i) => !isSentence(clean(i)));
      if (lead.endsWith(":") && fragments && !isStructuralLine(lead, format)) {
        // The lead-in was held back from the paragraph; the group is one claim, ticked after the last bullet.
        const items = b.items.map(clean);
        units.push({
          text: `${lead} ${items.join(", ")}`,
          group: true,
          parts: [lead.replace(/:$/, ""), ...items],
          anchor: { block: bi, item: b.items.length - 1 },
        });
        return;
      }
      b.items.forEach((item, ii) => {
        const t = clean(item);
        if (hasLetters(t) && !isStructuralLine(t, format)) units.push({ text: t, group: false, parts: [t], anchor: { block: bi, item: ii } });
      });
      return;
    }
    const next = blocks[bi + 1];
    b.lines.forEach((rawLine, li) => {
      const line = clean(rawLine);
      if (isStructuralLine(line, format)) return;
      const pieces = linePieces(line);
      pieces.forEach((piece, pi) => {
        const isLead = next?.type === "bullets" && li === b.lines.length - 1 && pi === pieces.length - 1 && piece.endsWith(":");
        if (isLead && next.items.some((i) => !isSentence(clean(i)))) return; // checked with its bullets
        let t = format === "faq" ? piece.replace(/^A:\s*/, "") : piece;
        if (!hasLetters(t) || isStructuralLine(t, format)) return;
        if (faqOpener && !faqOpener.done) {
          // A very short direct answer ("Yes.", "They're in Pro.") is checked with the sentence after it.
          if (!faqOpener.text && t.split(" ").length <= 4 && (pi < pieces.length - 1 || li < b.lines.length - 1)) {
            faqOpener.text = t;
            return;
          }
          if (faqOpener.text) t = `${faqOpener.text} ${t}`;
          faqOpener.done = true;
        }
        units.push({ text: t, group: false, parts: [t], anchor: { block: bi, line: li, piece: pi } });
      });
    });
    if (faqOpener?.text && !faqOpener.done) {
      // The opener was the whole answer: check it on its own.
      const last = b.lines.length - 1;
      units.push({ text: faqOpener.text, group: false, parts: [faqOpener.text], anchor: { block: bi, line: last, piece: linePieces(clean(b.lines[last])).length - 1 } });
      faqOpener = { text: "", done: true };
    }
  });
  return units;
}
