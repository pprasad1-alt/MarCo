/** MarCo's public address, for links in metadata, the sitemap and llms.txt. */
export function siteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel}`;
  return "https://marco-ai-project.vercel.app";
}

export const SITE_NAME = "MarCo";
export const SITE_DESCRIPTION =
  "MarCo shows founder-led B2B SaaS companies how AI assistants like Gemini describe them, what they get wrong or leave out, and the evidence-backed correction to make first.";

/** Pages that must never be indexed or listed (private audits, accounts, admin, links). */
export const PRIVATE_PATHS = ["/snapshot/", "/audit/", "/action/", "/account", "/admin", "/s/", "/signin", "/signup", "/owner", "/backups", "/debug", "/styleguide", "/api/", "/auth/"];

/** The landing-page FAQ (also published as FAQPage structured data and in llms.txt). */
export const FAQ: { q: string; a: string }[] = [
  {
    q: "What does MarCo check?",
    a: "MarCo asks AI assistants the questions your buyers ask: some that don't name you (does the AI include you?) and some about your company (does it describe you correctly?). It compares the answers with facts from your own website that you confirm, labels each finding as accurate, inaccurate, unverifiable, a visibility gap or a coverage gap, and recommends one specific correction with a draft.",
  },
  {
    q: "Which AI assistants does it check?",
    a: "Live audits use Google Gemini, with Google Search grounding where available or a clearly labelled simulation otherwise. Our sample report also compares answers collected by hand from ChatGPT, Claude and Gemini. Live ChatGPT and Claude audits are on the roadmap.",
  },
  {
    q: "Is my data private?",
    a: "Your audits are private to your account. MarCo sends only public website content and the buyer questions to Gemini and Tavily, never your email address. Share links show only public-source findings, expire after 30 days and can be turned off. You can delete your account and data at any time.",
  },
  {
    q: "Does MarCo publish anything for me?",
    a: "No. MarCo never publishes anything. It drafts corrections for you to review, approve and export, and only you can mark a correction as published.",
  },
  {
    q: "How is this different from asking ChatGPT myself?",
    a: "MarCo asks a fixed set of buyer questions several times, keeps the AI's exact words and sources, checks every claim against facts you confirmed, and never calls an omission an error. It tells you what matters most and what to fix first, and a re-audit with the same questions shows whether answers changed. The results are directional, not a guarantee.",
  },
];
