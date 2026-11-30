/**
 * Reads a sample-report data document (Markdown, like fixtures/samples/tally-data.md)
 * into the parts of a manually collected sample: questions, facts and each
 * assistant's answers.
 *
 * Answers are copied word for word. Only Markdown formatting is removed, because
 * reports show answers as plain text: bold and italic marks, link syntax (the link
 * text stays; the link becomes a source), backslash escapes and table pipes at the
 * edges of rows (each table row becomes one line, cells separated by " | ").
 * Lines that are the collector's own notes, such as "[Follow-up buttons: …]" or
 * "[Interactive questionnaire: …]", are left out.
 */
import type { FactType, FocusArea, QuestionType } from "@/lib/types";

export type DocSource = { title?: string; url?: string };
export type DocAnswer = { questionId: string; answer: string; sources: DocSource[]; screenshot: string | null };
export type DocQuestion = { id: string; text: string; type: QuestionType; focusArea: FocusArea };
export type DocFact = { id: string; factType: FactType; value: string; sourceUrl: string };

/** Section headings in the document for each assistant. */
export const DOC_SECTIONS = { chatgpt: "ChatGPT answers", claude: "Claude answers", gemini: "Gemini app answers" } as const;

const NOTE_LINE = /^\[(Follow-up buttons|Interactive questionnaire)\b[^\]]*\]$/i;

const FOCUS_BY_LABEL: Record<string, FocusArea> = {
  "product and features": "product_features",
  "pricing and plans": "pricing_plans",
  integrations: "integrations",
  "comparisons and alternatives": "comparisons_alternatives",
  "use cases and customers": "use_cases_customers",
  "company and credibility": "company_credibility",
};

const FACT_TYPE_BY_AREA: Record<string, FactType> = {
  pricing: "pricing",
  product: "product_feature",
  integrations: "integration",
  company: "company",
  competitors: "competitor_positioning",
  "use cases": "use_case",
  customers: "customer",
};

/** The lines of one "## Heading" section (without the heading). */
function section(md: string, heading: string): string[] {
  const lines = md.split("\n");
  const start = lines.findIndex((l) => l.trim() === `## ${heading}`);
  if (start === -1) throw new Error(`The document has no "## ${heading}" section.`);
  const end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  return lines.slice(start + 1, end === -1 ? undefined : end);
}

/** Splits a Markdown table row into trimmed cells (escaped pipes stay inside a cell). */
function cells(row: string): string[] {
  return row
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.trim());
}

const isSeparatorRow = (row: string) => /^\|?\s*:?-{3,}/.test(row.trim()) && /^[\s|:-]+$/.test(row.trim());

/** Rows of the first table after a "### Heading" (or in the section if no subheading given). */
function tableRows(lines: string[]): string[][] {
  const rows = lines.filter((l) => l.trim().startsWith("|") && !isSeparatorRow(l));
  return rows.slice(1).map(cells); // drop the header row
}

/** Markdown inline formatting → plain text, collecting links as sources. */
export function plainInline(text: string, links: DocSource[] = []): string {
  // Protect escaped characters first, so "\*" stays a literal asterisk.
  const ESC = "\u0000";
  let s = text
    .replace(/&#91;/g, `${ESC}[`)
    .replace(/&#93;/g, `${ESC}]`)
    .replace(/\\([\\`*_{}[\]()#+\-.!|~>])/g, (_, ch: string) => `${ESC}${ch}`);
  // Links: keep the text, remember the address.
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, label: string, url: string) => {
    links.push({ title: label.replace(new RegExp(ESC, "g"), ""), url });
    return label;
  });
  s = s
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/(^|[^\w*])\*([^*\n]+)\*(?=[^\w*]|$)/g, "$1$2")
    .replace(/`([^`]+)`/g, "$1");
  return s.replace(new RegExp(ESC, "g"), "");
}

/** One quoted answer block (lines starting with ">") → plain text. */
export function plainAnswer(blockLines: string[], links: DocSource[] = []): string {
  const out: string[] = [];
  for (const raw of blockLines) {
    const line = raw.replace(/^>\s?/, "");
    if (line.trim().startsWith("|")) {
      if (isSeparatorRow(line)) continue;
      out.push(cells(line).map((c) => plainInline(c, links)).join(" | "));
      continue;
    }
    const plain = plainInline(line, links);
    if (NOTE_LINE.test(plain.trim())) continue;
    out.push(plain.replace(/\s+$/, ""));
  }
  return out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** "Sources: Zapier +2, Toolradar; product website links. Screenshot: chatgpt-q1.png" */
function parseSourcesLine(line: string): { names: string[]; screenshot: string | null } {
  const shot = line.match(/Screenshot:\s*([\w.-]+\.(?:png|jpe?g|webp))/i)?.[1] ?? null;
  const body = line
    .replace(/^Sources:\s*/i, "")
    .replace(/\s*Screenshot:.*$/i, "")
    .replace(/\.\s*$/, "");
  // Split on commas and semicolons, but not inside brackets ("tally.so (plans and pricing, discounts)").
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of body) {
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if ((ch === "," || ch === ";") && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += ch;
  }
  parts.push(cur);
  const names = parts
    .map((n) => n.trim())
    .filter((n) => n && !/^(none listed|product website links?.*|plus \d+ more.*)$/i.test(n));
  return { names, screenshot: shot };
}

/** Each "### Qn: …" answer in an assistant's section. */
export function docAnswers(md: string, heading: string): DocAnswer[] {
  const lines = section(md, heading);
  const answers: DocAnswer[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^### (Q\d+):/);
    if (!m) continue;
    const block: string[] = [];
    let j = i + 1;
    while (j < lines.length && !/^>/.test(lines[j])) j++;
    while (j < lines.length && /^>/.test(lines[j])) block.push(lines[j++]);
    const sourcesLine = lines.slice(j, j + 4).find((l) => /^Sources:/i.test(l.trim())) ?? "";
    const links: DocSource[] = [];
    const answer = plainAnswer(block, links);
    const { names, screenshot } = parseSourcesLine(sourcesLine.trim());
    // Sources: the links shown in the answer (once each), then the source names listed under it.
    const sources: DocSource[] = [];
    const seen = new Set<string>();
    for (const l of links) {
      const key = l.url!.replace(/[?#].*$/, "").replace(/\/$/, "");
      if (seen.has(key)) continue;
      seen.add(key);
      sources.push(l);
    }
    // A listed name that repeats a link already shown ("tally.so/pricing", "zapier", "tally.so (7 pages)") isn't added twice.
    const repeats = (name: string) => {
      const base = name.replace(/\s*\([^)]*\)\s*$/, "").trim().toLowerCase();
      return sources.some((s) => s.title?.toLowerCase() === base || s.title?.toLowerCase() === name.toLowerCase() || (base.includes(".") && s.url?.toLowerCase().includes(base)));
    };
    for (const n of names) if (!repeats(n)) sources.push({ title: n });
    answers.push({ questionId: m[1].toLowerCase(), answer, sources, screenshot });
  }
  return answers;
}

/** The "Company and questions" table. */
export function docQuestions(md: string): DocQuestion[] {
  return tableRows(section(md, "Company and questions")).map((c) => {
    const [id, text, type, focus] = c;
    const focusArea = FOCUS_BY_LABEL[focus.toLowerCase()];
    if (!focusArea) throw new Error(`Unknown focus area "${focus}" for ${id}.`);
    return { id: id.toLowerCase(), text: plainInline(text), type: /^discovery/i.test(type) ? "discovery" : "fact_verification", focusArea };
  });
}

/** The "Verified facts" table. */
export function docFacts(md: string): DocFact[] {
  return tableRows(section(md, "Verified facts")).map((c) => {
    const [id, value, area, source] = c;
    const factType = FACT_TYPE_BY_AREA[area.toLowerCase()];
    if (!factType) throw new Error(`Unknown fact area "${area}" for ${id}.`);
    const url = source.match(/\((https?:\/\/[^)\s]+)\)/)?.[1];
    if (!url) throw new Error(`No source link for ${id}.`);
    return { id: id.toLowerCase(), factType, value: plainInline(value), sourceUrl: url };
  });
}
