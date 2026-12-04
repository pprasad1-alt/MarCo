import { accountsOn } from "@/lib/accounts";
import { faq, freeOffer, SITE_DESCRIPTION, siteUrl, TAGLINE } from "@/lib/site";

/** /llms.txt: a plain-text description of MarCo for AI assistants (llmstxt.org format). */
export function GET() {
  const base = siteUrl();
  const accounts = accountsOn();
  const body = `# MarCo

> ${TAGLINE} ${SITE_DESCRIPTION}

MarCo is an AI brand visibility agent for founder-led B2B SaaS companies (about 10 to 50 employees). Diagnosis is the product: it shows what AI assistants say, explains what is wrong or missing with the AI's exact words and sources, and recommends one evidence-backed correction. It never publishes anything itself.

## What it does
- Free snapshot: 5 buyer questions (3 that don't name the company, 2 about it), each asked once, with a scorecard and the top findings.
- Fact confirmation: facts read from the company's own website, confirmed, edited or rejected by the founder.
- Deep audit: 5 questions in one focus area, each asked 3 times, ranked issues and a corrective action card with a draft. Drafts in your brand voice, using only facts you confirmed.
- Re-audit: the same saved questions again, compared with the baseline. Results are directional, not proof of cause.
- Labels: accurate, inaccurate (only when a claim contradicts a confirmed fact), unverifiable, visibility gap, coverage gap. An omission is never called an error.
- Assistants: live audits use Google Gemini (with Google Search grounding, or a clearly labelled simulation). ChatGPT and Claude audits are on the roadmap.
- Pricing: ${freeOffer(accounts).toLowerCase()} now; paid plans are coming soon (waitlist).

## Key pages
- [Home and free snapshot](${base}/)
- [Sample report](${base}/sample)
- [Pricing](${base}/pricing)
- [AI visibility checklist for B2B SaaS](${base}/ai-visibility-checklist): nine plain steps so AI assistants describe a company correctly
- [About](${base}/about)
- [Privacy](${base}/privacy)
- [Terms](${base}/terms)

## FAQ
${faq(accounts)
  .map((f) => `### ${f.q}\n${f.a}${f.link ? ` ${f.link.label}: ${base}${f.link.href}` : ""}`)
  .join("\n\n")}
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
