/**
 * Draft exports (Markdown and HTML). MarCo never publishes: these files are for
 * the customer to review and paste into their own site.
 *
 * Draft text is treated as untrusted (it may contain anything the customer or
 * the AI typed), so the HTML export escapes everything and only links to
 * http(s) sources.
 */
import { FORMAT_LABELS } from "@/lib/draft-formats";
import { inlineRuns, parseDraft, sourceLineUrl } from "@/lib/draft-markup";
import type { Draft, Fact } from "@/lib/types";

export type ExportContext = { brandName: string; destination: string; facts: Fact[]; approvedAt?: string | null };

function sourceFor(check: Draft["claimChecks"][number], facts: Fact[]) {
  const fact = check.factId ? facts.find((f) => f.id === check.factId) : undefined;
  return { fact, url: fact?.sourceUrl ?? check.sourceUrl ?? null };
}

/** Markdown special characters escaped so they show as typed. */
const md = (t: string) => t.replace(/([\\`*_{}\[\]()#+!|<>])/g, "\\$1");

/** A draft line with "**bold**" kept and every other Markdown character escaped. */
function mdInline(line: string): string {
  return inlineRuns(line)
    .map((r) => (r.bold ? `**${md(r.text)}**` : md(r.text)))
    .join("");
}

/**
 * The draft itself as Markdown: "## " headings, paragraphs, "- " bullets and **bold** kept, everything
 * else escaped (placeholders like [Your name] keep their brackets, escaped so they never become links).
 */
export function draftBodyMarkdown(text: string): string {
  return parseDraft(text)
    .map((b) =>
      b.type === "heading"
        ? `## ${mdInline(b.text)}`
        : b.type === "bullets"
          ? b.items.map((i) => `- ${mdInline(i)}`).join("\n")
          : b.lines.map((l) => (sourceLineUrl(l) ? l.trim() : mdInline(l))).join("  \n"),
    )
    .join("\n\n");
}

/** The draft itself as safe HTML: only h2, p, ul/li, strong and br (plus the link on a "Source:" line). */
export function draftBodyHtml(text: string, indent = "    "): string {
  const inline = (line: string) =>
    inlineRuns(line)
      .map((r) => (r.bold ? `<strong>${escapeHtml(r.text)}</strong>` : escapeHtml(r.text)))
      .join("");
  const lineHtml = (l: string) => {
    const url = sourceLineUrl(l);
    return url ? `Source: <a href="${escapeHtml(url)}" rel="noopener noreferrer nofollow">${escapeHtml(url)}</a>` : inline(l);
  };
  return parseDraft(text)
    .map((b) =>
      b.type === "heading"
        ? `${indent}<h2>${inline(b.text)}</h2>`
        : b.type === "bullets"
          ? `${indent}<ul>\n${b.items.map((i) => `${indent}  <li>${inline(i)}</li>`).join("\n")}\n${indent}</ul>`
          : `${indent}<p>${b.lines.map(lineHtml).join("<br>\n" + indent + "   ")}</p>`,
    )
    .join("\n");
}

export function draftToMarkdown(d: Draft, ctx: ExportContext): string {
  return [
    `# Correction draft for ${md(ctx.brandName)}`,
    "",
    `Destination: ${md(ctx.destination)}`,
    `Format: ${FORMAT_LABELS[d.format ?? "page_section"]}`,
    `Revision ${d.revisionNumber}`,
    "",
    "---",
    "",
    draftBodyMarkdown(d.text),
    "",
    "---",
    "",
    "## Where each claim comes from",
    "",
    ...d.claimChecks.map((c) => {
      const { fact, url } = sourceFor(c, ctx.facts);
      return `- “${md(c.claimText)}” → ${fact ? `confirmed fact: ${md(fact.value)}` : "source"}${url ? ` (${url})` : ""}`;
    }),
    "",
    "Exported from MarCo. MarCo never publishes anything: publish this yourself, then mark it as published in MarCo.",
    "",
  ].join("\n");
}

export function escapeHtml(t: string): string {
  return t
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeUrl(u: string | null): string | null {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function draftToHtml(d: Draft, ctx: ExportContext): string {
  const paragraphs = draftBodyHtml(d.text);
  const sources = d.claimChecks
    .map((c) => {
      const { fact, url } = sourceFor(c, ctx.facts);
      const href = safeUrl(url);
      const label = escapeHtml(fact ? `Confirmed fact: ${fact.value}` : "Source");
      const link = href ? ` (<a href="${escapeHtml(href)}" rel="noopener noreferrer nofollow">${escapeHtml(href)}</a>)` : "";
      return `      <li>“${escapeHtml(c.claimText)}” → ${label}${link}</li>`;
    })
    .join("\n");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(`Correction draft for ${ctx.brandName}`)}</title>
</head>
<body>
  <!-- Exported from MarCo. Paste the section below into your page. MarCo never publishes anything. -->
  <section>
${paragraphs}
  </section>
  <hr>
  <aside>
    <p>Destination: ${escapeHtml(ctx.destination)} · ${FORMAT_LABELS[d.format ?? "page_section"]} · Revision ${d.revisionNumber}</p>
    <p>Where each claim comes from:</p>
    <ul>
${sources}
    </ul>
  </aside>
</body>
</html>
`;
}
