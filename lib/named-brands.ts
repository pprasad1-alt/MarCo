/**
 * Which products or companies an AI answer lists or recommends. From the saved reading
 * (analysis v5 namedBrands) when there is one; otherwise from the answer's own layout:
 * list items, headings and bold names. Every name returned appears in the answer.
 */
import { mentionsBrand } from "@/lib/prompts";
import type { AuditRun } from "@/lib/types";

const NOT_A_NAME = new Set(
  "best top key features feature pricing price prices pros cons why what how when which who summary overview option options note notes ideal for free paid plan plans the a an and or recommendation recommendations conclusion verdict example examples tip tips step steps comparison alternatives alternative bottom line strengths weaknesses use case cases considerations factors final thoughts quick look here it this these they you your if in on with also other others more less good great popular leading budget enterprise small large mid-market integrations integration support customer customers ease of setup setting up when to choose choose consider quick pick one two three basic plus starter business bronze silver gold premium team teams pro standard growth unlimited honorable mentions mention catch trade look watch cheat sheet research document documents automation customization scalability ai".split(
    " ",
  ),
);

function looksLikeName(s: string): boolean {
  const words = s.split(/\s+/);
  if (words.length > 3 || s.length < 2 || s.length > 40 || /[?!]/.test(s) || /\d/.test(s)) return false;
  if (!/^[A-Z]/.test(s)) return false;
  // Every word looks like part of a name ("Google Forms", "forms.app" aside), and it isn't a heading word.
  if (!words.every((w) => /^[A-Z]/.test(w) || /^[a-z]+\.[a-z]+$/.test(w) || w === "&")) return false;
  return !NOT_A_NAME.has(words[0].toLowerCase().replace(/[^a-z-]/g, ""));
}

/** Names from the answer's layout: "1. **Fabriq** – …", "### Tervene", "- Redzone: …", "**Name**". */
export function namesFromLayout(answer: string): string[] {
  const out: string[] = [];
  const push = (raw: string | undefined) => {
    const n = raw?.replace(/\*\*|__/g, "").replace(/^\d+[.)]\s*/, "").replace(/[:\-–—(].*$/, "").replace(/[.,;]+$/, "").trim();
    if (n && looksLikeName(n) && !out.some((o) => o.toLowerCase() === n.toLowerCase())) out.push(n);
  };
  for (const line of answer.split("\n")) {
    const lead = line.match(/^\s*(?:#{1,6}\s*|[-*•]\s+|\d+[.)]\s+)(?:\*\*|__)?([^*_:\n|–—]+?)(?:\*\*|__)?\s*(?:[:\-–—(|]|$)/);
    if (lead) push(lead[1]);
    for (const m of line.matchAll(/\*\*([^*\n]{2,40})\*\*/g)) push(m[1]);
  }
  return out;
}

export function namedBrandsOf(run: Pick<AuditRun, "answer"> & { analysis?: { namedBrands?: string[] } }): string[] {
  const answer = run.answer ?? "";
  const list = run.analysis?.namedBrands ?? namesFromLayout(answer);
  return list.filter((n) => mentionsBrand(answer, n));
}
