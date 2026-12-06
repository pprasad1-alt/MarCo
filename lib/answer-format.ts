/**
 * Display helpers for AI answers. They change only how an answer is shown, never the
 * stored text: quotes and word-for-word checks always use the answer exactly as saved.
 * Answers are untrusted text, so this produces plain data for React to render (no HTML,
 * and links are shown as text, not followed).
 */
import type { RawCitation } from "@/lib/types";

export type Inline = { text: string; bold: boolean }[];
export type Block =
  | { type: "paragraph"; inline: Inline }
  | { type: "heading"; inline: Inline }
  /** `numbers`: for a numbered list, the number written on each item ("2." stays 2, even after a paragraph). */
  | { type: "list"; ordered: boolean; items: Inline[]; numbers?: number[] }
  | { type: "table"; header: Inline[]; rows: Inline[][] };

/** "**bold**" becomes bold; "[text](url)" becomes its text; backslash escapes are dropped. */
export function parseInline(text: string): Inline {
  const clean = text.replace(/\[([^\]]+)\]\((?:https?:\/\/)[^)\s]+\)/g, "$1").replace(/\\([\\`*_{}[\]()#+\-.!|~>])/g, "$1");
  const out: Inline = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  for (const m of clean.matchAll(re)) {
    if (m.index! > last) out.push({ text: clean.slice(last, m.index), bold: false });
    out.push({ text: m[1], bold: true });
    last = m.index! + m[0].length;
  }
  if (last < clean.length) out.push({ text: clean.slice(last), bold: false });
  return out.length ? out : [{ text: "", bold: false }];
}

const cellsOf = (line: string) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.trim());
const isSeparator = (line: string) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line);
const isTableLine = (line: string) => line.includes("|") && cellsOf(line).length >= 2;

/** Splits an answer into paragraphs, headings, lists and tables. */
export function parseAnswer(answer: string): Block[] {
  const lines = answer.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    // Tables: Markdown ("| a | b |" + "| --- |") or plain "a | b | c" rows (at least 2 lines, same number of cells).
    if (isTableLine(line)) {
      const group: string[] = [];
      let j = i;
      while (j < lines.length && lines[j].trim() && (isTableLine(lines[j]) || isSeparator(lines[j]))) group.push(lines[j++]);
      const rows = group.filter((l) => !isSeparator(l)).map(cellsOf);
      const width = rows[0].length;
      if (rows.length >= 2 && rows.every((r) => r.length === width)) {
        blocks.push({ type: "table", header: rows[0].map(parseInline), rows: rows.slice(1).map((r) => r.map(parseInline)) });
        i = j;
        continue;
      }
    }
    const heading = line.match(/^\s*#{1,6}\s+(.*)$/);
    if (heading) {
      blocks.push({ type: "heading", inline: parseInline(heading[1]) });
      i++;
      continue;
    }
    const bullet = /^\s*(?:[-*•])\s+/;
    const numbered = /^\s*\d+[.)]\s+/;
    if (bullet.test(line) || numbered.test(line)) {
      const ordered = !bullet.test(line);
      const re = ordered ? numbered : bullet;
      const items: Inline[] = [];
      const numbers: number[] = [];
      while (i < lines.length && re.test(lines[i])) {
        if (ordered) numbers.push(Number(lines[i].match(/\d+/)![0]));
        items.push(parseInline(lines[i++].replace(re, "")));
      }
      blocks.push(ordered ? { type: "list", ordered, items, numbers } : { type: "list", ordered, items });
      continue;
    }
    // A paragraph: consecutive plain lines, kept as separate lines.
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !bullet.test(lines[i]) && !numbered.test(lines[i]) && !/^\s*#{1,6}\s/.test(lines[i]) && !isTableLine(lines[i])) {
      para.push(lines[i++]);
    }
    if (para.length === 0) {
      // A single table-looking line that isn't a table: show it as text.
      para.push(lines[i++]);
    }
    blocks.push({ type: "paragraph", inline: parseInline(para.join("\n")) });
  }
  return blocks;
}

/**
 * True when the answer's own text lists its sources: a "Sources:" (or References, Citations) line,
 * a link, or a bracketed site name such as "[tally.so]". Then "Citation evidence unavailable" isn't shown.
 */
export function answerListsSources(answer: string): boolean {
  if (/^[\s>#*_-]*(sources?|references|citations|links)[*_]*\s*(:|$)/im.test(answer)) return true;
  if (/https?:\/\/\S+/i.test(answer)) return true;
  return /\[[\w-]+(\.[\w-]+)*\.[a-z]{2,}\]/i.test(answer);
}

/** The plain words of an answer as displayed (for checking that formatting never drops or adds words). */
export function displayedWords(blocks: Block[]): string[] {
  const text = (inl: Inline) => inl.map((p) => p.text).join("");
  const parts = blocks.flatMap((b) =>
    b.type === "table" ? [...b.header.map(text), ...b.rows.flat().map(text)] : b.type === "list" ? b.items.map(text) : [text(b.inline)],
  );
  return parts.join(" ").split(/\s+/).filter(Boolean);
}

export type SourceGroup = { label: string; href: string | null; count: number };

/** Hosts that only redirect to the real page (e.g. Gemini grounding): grouped by their title instead. */
const REDIRECT_HOSTS = /(^|\.)vertexaisearch\.cloud\.google\.com$|(^|\.)grounding-api-redirect/;

/** Sources grouped by website, with counts: "tally.so (8)". The first link of each group is kept. */
export function groupSources(sources: RawCitation[]): SourceGroup[] {
  const groups = new Map<string, SourceGroup>();
  for (const s of sources) {
    let host: string | null = null;
    try {
      host = s.url ? new URL(s.url).hostname.replace(/^www\./, "") : null;
    } catch {
      host = null;
    }
    const label = host && !REDIRECT_HOSTS.test(host) ? host : (s.title?.trim() || host || s.url || "Source");
    const key = label.toLowerCase();
    const g = groups.get(key);
    if (g) g.count += 1;
    else groups.set(key, { label, href: s.url && /^https?:\/\//i.test(s.url) ? s.url : null, count: 1 });
  }
  return [...groups.values()];
}

/** A quote as displayed: a leading list marker ("- ", "1. ") is left off. The stored quote is unchanged. */
export function displayQuote(quote: string): string {
  return quote.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "");
}

/**
 * A visibility-gap quote: the answer's first 2 sentences (Markdown symbols and citation markers
 * removed, headings and table rows skipped), so the card doesn't repeat the whole answer.
 */
export function leadSentences(answer: string, count = 2): string {
  const lines = answer
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^#{1,6}\s/.test(l) && !/^\|/.test(l) && !/^[-*_]{3,}$/.test(l));
  const plain = lines
    .map((l) => l.replace(/^(?:[-*•]|\d+[.)])\s+/, "").replace(/\s*\[\d+(?:\s*,\s*\d+)*\]/g, "").replace(/\*\*|__|`/g, ""))
    .map((l) => (/[.!?:;]$/.test(l) ? l : `${l}.`))
    .join(" ");
  const sentences = plain.match(/[^.!?]+(?:[.!?]+|$)(?:\s+|$)/g) ?? [plain];
  return sentences.slice(0, count).join("").trim();
}
