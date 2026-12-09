/**
 * Draft text is "Markdown-lite": only four things are understood, everything else is plain text.
 *  - "## " headings
 *  - "**bold**" inside a line
 *  - "- " bullets
 *  - paragraphs, separated by blank lines (lines inside a paragraph keep their line breaks)
 * Used by every place a draft is shown or exported (components/marco/draft-view.tsx, lib/export.ts)
 * and by the claim checks (lib/draft-formats.ts claimUnits), so all of them read a draft the same way.
 * Draft text is untrusted: renderers show it as text (React escapes it) and the HTML export escapes it.
 */

export type DraftBlock =
  | { type: "heading"; text: string }
  | { type: "paragraph"; lines: string[] }
  | { type: "bullets"; items: string[] };

const HEADING = /^#{1,3}\s+(.+)$/;
const BULLET = /^[-*•]\s+(.+)$/;

export function parseDraft(text: string): DraftBlock[] {
  const blocks: DraftBlock[] = [];
  let para: string[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ type: "paragraph", lines: para });
    if (bullets.length) blocks.push({ type: "bullets", items: bullets });
    para = [];
    bullets = [];
  };
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trim().replace(/\s+/g, " ");
    if (!line) {
      flush();
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      flush();
      blocks.push({ type: "heading", text: h[1].trim() });
      continue;
    }
    const b = BULLET.exec(line);
    if (b) {
      if (para.length) flush();
      bullets.push(b[1].trim());
      continue;
    }
    if (bullets.length) flush();
    para.push(line);
  }
  flush();
  return blocks;
}

/** A line split into "**bold**" and plain runs. Unpaired "**" stays as typed. */
export function inlineRuns(line: string): { text: string; bold: boolean }[] {
  const runs: { text: string; bold: boolean }[] = [];
  const re = /\*\*([^*]+?)\*\*/g;
  let last = 0;
  for (let m = re.exec(line); m; m = re.exec(line)) {
    if (m.index > last) runs.push({ text: line.slice(last, m.index), bold: false });
    runs.push({ text: m[1], bold: true });
    last = m.index + m[0].length;
  }
  if (last < line.length) runs.push({ text: line.slice(last), bold: false });
  return runs;
}

/** The line without its "**" marks (what the claim checks read). */
export function plainLine(line: string): string {
  return inlineRuns(line)
    .map((r) => r.text)
    .join("");
}

/** A paragraph line split into sentences, text kept as written (the claim checks and the ticks use the same pieces). */
export function linePieces(line: string): string[] {
  return line
    .split(/(?<=[.!?][”"’)]?)\s+(?=[^\s])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Words in a draft (for the word limits per format). */
export function wordCount(text: string): number {
  return plainLine(text.replace(/^#{1,3}\s+|^[-*•]\s+/gm, "")).split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** The only link a draft may show: a "Source: https://…" line. */
export function sourceLineUrl(line: string): string | null {
  const m = /^Source:\s+(https?:\/\/\S+)$/.exec(line.trim());
  if (!m) return null;
  try {
    const u = new URL(m[1]);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Builds draft text from blocks (one blank line between blocks). */
export function blocksToText(blocks: DraftBlock[]): string {
  return blocks
    .map((b) => (b.type === "heading" ? `## ${b.text}` : b.type === "bullets" ? b.items.map((i) => `- ${i}`).join("\n") : b.lines.join("\n")))
    .join("\n\n");
}

