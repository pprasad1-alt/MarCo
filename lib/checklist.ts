/**
 * "AI visibility checklist": plain steps a small B2B SaaS team can take so AI assistants describe
 * them correctly. Practical, well-established advice; any example comes from MarCo's own data
 * (the Tally sample, our test runs). No statistics unless they are sourced (see CLAUDE.md).
 */
export type ChecklistItem = { id: string; title: string; why: string; how: string[]; example?: string };

export const CHECKLIST_TITLE = "AI visibility checklist for B2B SaaS";
export const CHECKLIST_INTRO =
  "Nine plain steps that help AI assistants describe your company correctly. Most take an afternoon, and none need an SEO specialist.";

export const CHECKLIST: ChecklistItem[] = [
  {
    id: "one-sentence",
    title: "Say what you are in one plain sentence",
    why: "AI answers repeat how your company is described. If your name is shared with another product, a vague description makes a mix-up more likely.",
    how: [
      "Write one sentence: “[Name] is a [category] for [buyer].”",
      "Use the same sentence on your homepage, your About page and in your page description.",
      "Use it on your LinkedIn, review-site and directory profiles too.",
    ],
    example:
      "In our Tally sample, Gemini’s answer to “What are the main features of Tally?” began by describing TallyPrime, a different product with a similar name.",
  },
  {
    id: "prices-as-text",
    title: "Put your prices in plain text",
    why: "AI tools and the services that feed them read the words on the page. Prices shown only in images, sliders or scripts may never be read.",
    how: [
      "List each plan’s name and price as text on your pricing page.",
      "Say clearly what is free, and what each plan adds.",
      "Say whether prices are per user, per month, or billed yearly.",
    ],
    example:
      "In one of our test runs on a real SaaS site, the plan prices loaded through scripts after the page opened. MarCo couldn’t read them, so the AI’s price claims couldn’t be checked.",
  },
  {
    id: "organization-data",
    title: "Add Organization structured data",
    why: "Structured data tells machines, in a fixed format, who you are: your name, website, logo and official profiles.",
    how: [
      "Add one Organization block (schema.org) to your homepage.",
      "Include your name, website address, logo and links to your official profiles.",
      "Keep the name exactly as you use it everywhere else.",
    ],
  },
  {
    id: "robots",
    title: "Check that robots.txt doesn’t block AI tools by accident",
    why: "Your robots.txt file tells crawlers what they may read. A blanket rule can keep your pages away from AI search tools you’d like to appear in.",
    how: [
      "Open yoursite.com/robots.txt.",
      "Look for rules that block all bots, or block AI crawlers by name.",
      "Each AI company publishes the names of its crawlers. Decide which ones you allow.",
    ],
  },
  {
    id: "answer-pages",
    title: "Answer buyer questions on your own pages",
    why: "When buyers ask “what’s the best tool for…”, AI answers lean on pages that compare tools and answer the question directly.",
    how: [
      "Publish honest comparison pages (“[You] vs [competitor]”) and an “alternatives to [competitor]” page where you fit.",
      "Write a page for each main use case, in your buyers’ words.",
      "Keep an FAQ that answers pricing, setup and security questions in full sentences.",
    ],
  },
  {
    id: "integrations",
    title: "List every integration by name",
    why: "“Does it work with…?” is a common buyer question. AI can only repeat an integration it can find written down.",
    how: ["Keep one integrations page that names each tool as text.", "Say what each integration does in one line."],
  },
  {
    id: "listings",
    title: "Keep third-party listings current",
    why: "AI answers often draw on review sites, directories and “best tools” articles, not just your own site. An old price there gets repeated as fact.",
    how: [
      "Check your review-site and directory profiles every quarter.",
      "Update prices, plan names and your one-sentence description there.",
      "Ask authors of roundups that feature you to correct outdated details.",
    ],
    example:
      "In our Tally sample, all three assistants listed a Zapier article among their sources for “What are the best online form builder tools…?”, and Claude also listed G2.",
  },
  {
    id: "consistent",
    title: "Keep facts the same everywhere",
    why: "When your pricing page, help docs and listings disagree, an AI picks one version, sometimes the old one.",
    how: [
      "When a price or plan changes, update your site, docs and listings on the same day.",
      "Show a “last updated” date on your pricing page.",
    ],
  },
  {
    id: "measure",
    title: "Measure with repeated questions, not one chat",
    why: "AI answers change from one run to the next. One answer is a sample, not a verdict.",
    how: [
      "Write down 5 questions your buyers ask, including some that don’t name you.",
      "Ask each one several times, and keep the exact answers and sources.",
      "Check again a few weeks after you make a change. Any change is directional, not proof.",
    ],
  },
];
