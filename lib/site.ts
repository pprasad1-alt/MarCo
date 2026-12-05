/** MarCo's public address, for links in metadata, the sitemap and llms.txt. */
export function siteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel}`;
  return "https://marco-ai-project.vercel.app";
}

export const SITE_NAME = "MarCo";

/** MarCo's tagline: the diagnosis and the correction. Used in the hero, page titles, share image, structured data and llms.txt. */
export const TAGLINE = "See what AI says about you. Fix what's wrong.";
/** The page title for the home page and the default title. */
export const HOME_TITLE = `MarCo: ${TAGLINE}`;
export const SITE_DESCRIPTION =
  "MarCo shows founder-led B2B SaaS companies how AI assistants like Gemini describe them, what they get wrong or leave out, and the evidence-backed correction to make first.";

/** Pages that must never be indexed or listed (private audits, accounts, admin, links). */
export const PRIVATE_PATHS = ["/snapshot/", "/audit/", "/action/", "/account", "/admin", "/s/", "/signin", "/signup", "/owner", "/backups", "/demo", "/debug", "/styleguide", "/api/", "/auth/"];

export type FaqItem = { q: string; a: string; link?: { href: string; label: string } };

/**
 * The landing-page FAQ (also published as FAQPage structured data and in llms.txt).
 * The wording follows MARCO_ACCOUNTS: with accounts off, no answer mentions accounts;
 * turning accounts on restores the account wording. Callers pass accountsOn().
 */
export function faq(accounts: boolean): FaqItem[] {
  return [
    {
      q: "What does MarCo check?",
      a: "MarCo asks AI assistants the questions your buyers ask: some that don't name you (does the AI include you?) and some about your company (does it describe you correctly?). It compares the answers with facts from your own website that you confirm, labels each finding as accurate, inaccurate, unverifiable, a visibility gap, a coverage gap or a potential brand confusion (when the answer describes a different product with your name), and recommends a specific correction, or tells you when none is needed. It also checks whether AI crawlers can read your site, whether your own pages answer the same buyer questions (website coverage) and, in the deep audit, whether AI can tell your brand name apart from other products with a similar name.",
    },
    {
      q: "Which AI assistants does it check?",
      a: "Live audits use Google Gemini, with Google Search grounding where available or a clearly labelled simulation otherwise. Our sample report also compares answers collected by hand from ChatGPT, Claude and Gemini. Live ChatGPT and Claude audits are on the roadmap.",
    },
    {
      q: "Is my data private?",
      a: accounts
        ? "Your audits are private to your account. MarCo sends only public website content and the buyer questions to Gemini and Tavily, never your email address. Share links show only public-source findings, expire after 30 days and can be turned off. You can delete your account and data at any time."
        : "Your audits are private to the browser that ran them, unless you create a share link. MarCo sends only public website content and the buyer questions to Gemini and Tavily. Share links show only public-source findings, expire after 30 days and can be turned off.",
    },
    {
      q: "Does MarCo publish anything for me?",
      a: "No. MarCo never publishes anything. It drafts corrections for you to review, approve and export, and only you can mark a correction as published.",
    },
    {
      q: "What if AI gets everything right?",
      a: "Then MarCo says so. A question where every checked claim matches your facts is marked \u201cNo correction recommended\u201d, instead of MarCo inventing work for you.",
    },
    {
      q: "How much does it cost?",
      a: accounts
        ? "The free snapshot is free, and a free account adds 1 deep audit, 1 correction and 1 re-audit. Paid plans are coming soon."
        : "The free snapshot is free, and so are 1 deep audit with a correction and 1 re-audit for each company. Paid plans are coming soon.",
      link: { href: "/pricing", label: "See pricing" },
    },
    {
      q: "How is this different from asking ChatGPT myself?",
      a: "MarCo asks a fixed set of buyer questions: the free snapshot asks 5, and the deep audit asks each of its 5 questions 3 times. It keeps the AI's exact words and sources, checks every claim against facts you confirmed, and never calls an omission an error. It tells you what matters most and what to fix first, and a re-audit with the same questions shows whether answers changed. The results are directional, not a guarantee.",
    },
  ];
}

/** What MarCo offers for free, in the words used by llms.txt and the SoftwareApplication structured data. */
export function freeOffer(accounts: boolean): string {
  return accounts ? "Free snapshot and free account" : "Free snapshot and free deep audit";
}

/** Who MarCo is for (landing page, under the hero). */
export const AUDIENCE = "Built for founder-led B2B SaaS teams of 10 to 50 people without an SEO specialist.";

/**
 * "Why now" on the landing page: a sourced figure, with the link to the source.
 * Pew Research Center, 22 July 2025 (March 2025 browsing data from 900 U.S. adults).
 */
export const WHY_NOW = {
  text: "In a 2025 Pew Research Center study, Google users clicked a traditional search result in 8% of visits when an AI summary appeared, and in 15% of visits without one.",
  source: "Pew Research Center, July 2025",
  url: "https://www.pewresearch.org/short-reads/2025/07/22/google-users-are-less-likely-to-click-on-links-when-an-ai-summary-appears-in-the-results/",
};

/** "From snapshot to fix": the steps after the free snapshot. */
export const JOURNEY_STRIP = [
  "Confirm your facts",
  "Check your website coverage",
  "Deep audit (5 questions \u00d7 3 runs)",
  "Action card with a draft in your brand voice",
  "Re-audit with the same questions",
];

/** "What MarCo won't do": the trust strip. */
export const WONT_DO = ["Never publishes for you", "Never calls a missing mention an error", "Every drafted claim tied to a source"];

/** Where people can reach the team (About page, privacy page). */
export const CONTACT_EMAIL = "contact@marco.com";
