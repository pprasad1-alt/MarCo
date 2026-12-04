/**
 * Versioned prompt library.
 *
 * Templates use placeholders filled from the brand profile:
 *   {brand}        company name (fact-verification questions ONLY)
 *   {category}     e.g. "project management software"
 *   {competitor1}  first listed competitor, {competitor2} second
 *
 * Discovery/comparison questions NEVER name the brand: they measure whether
 * AI includes the brand unprompted. fillPrompt() enforces this.
 *
 * To change a question, add a new version instead of editing in place, so old
 * audits stay comparable (each audit run stores promptId + version + exact text).
 */
import { Prompt, type AuditQuestion, type Brand, type FocusArea } from "@/lib/types";

export const PROMPT_LIBRARY: Prompt[] = [
  {
    id: "pf-discovery-best-tools",
    focusArea: "product_features",
    type: "discovery",
    questionTemplate: "What are the best {category} tools for a small startup team?",
    version: 1,
  },
  {
    id: "pf-fact-main-features",
    focusArea: "product_features",
    type: "fact_verification",
    questionTemplate: "What are the main features of {brand}?",
    version: 1,
  },
  {
    id: "pp-fact-cost",
    focusArea: "pricing_plans",
    type: "fact_verification",
    questionTemplate: "How much does {brand} cost, and is there a free plan?",
    version: 1,
  },
  {
    id: "pp-discovery-free-plans",
    focusArea: "pricing_plans",
    type: "discovery",
    questionTemplate: "Which {category} tools have a good free plan for small teams?",
    version: 1,
  },
  {
    id: "int-fact-integrations",
    focusArea: "integrations",
    type: "fact_verification",
    questionTemplate: "Which tools does {brand} integrate with?",
    version: 1,
  },
  {
    id: "int-discovery-engineering",
    focusArea: "integrations",
    type: "discovery",
    questionTemplate: "Which {category} tools have the best integrations for software engineering teams?",
    version: 1,
  },
  {
    id: "cmp-discovery-alternatives",
    focusArea: "comparisons_alternatives",
    type: "discovery",
    questionTemplate: "What are the best alternatives to {competitor1}?",
    version: 1,
  },
  {
    id: "cmp-discovery-head-to-head",
    focusArea: "comparisons_alternatives",
    type: "discovery",
    questionTemplate:
      "How does {competitor1} compare to {competitor2} for a growing startup, and what other options should I consider?",
    version: 1,
  },
  {
    id: "uc-fact-who-uses",
    focusArea: "use_cases_customers",
    type: "fact_verification",
    questionTemplate: "What kinds of companies use {brand}, and what is it best for?",
    version: 1,
  },
  {
    id: "co-fact-founded",
    focusArea: "company_credibility",
    type: "fact_verification",
    questionTemplate: "Who is behind {brand}, and when was it founded?",
    version: 1,
  },

  // Additional questions used by deep audits (5 per focus area).
  {
    id: "pf-discovery-sprint-planning",
    focusArea: "product_features",
    type: "discovery",
    questionTemplate: "Which {category} tools are best for sprint planning and roadmaps?",
    version: 1,
  },
  {
    id: "pf-fact-time-tracking",
    focusArea: "product_features",
    type: "fact_verification",
    questionTemplate: "Does {brand} have built-in time tracking?",
    version: 1,
  },
  {
    id: "pf-fact-standout",
    focusArea: "product_features",
    type: "fact_verification",
    questionTemplate: "What makes {brand} different from {competitor1}?",
    version: 1,
  },
  {
    id: "pp-discovery-affordable",
    focusArea: "pricing_plans",
    type: "discovery",
    questionTemplate: "What is the most affordable {category} for a startup of about 20 people?",
    version: 1,
  },
  {
    id: "pp-fact-paid-plan",
    focusArea: "pricing_plans",
    type: "fact_verification",
    questionTemplate: "What does {brand}'s paid plan include, and how is it billed?",
    version: 1,
  },
  {
    id: "pp-discovery-per-user",
    focusArea: "pricing_plans",
    type: "discovery",
    questionTemplate: "Which {category} tools charge per user, and roughly how much?",
    version: 1,
  },
  {
    id: "int-discovery-slack",
    focusArea: "integrations",
    type: "discovery",
    questionTemplate: "Which {category} tools work best with Slack?",
    version: 1,
  },
  {
    id: "int-fact-github",
    focusArea: "integrations",
    type: "fact_verification",
    questionTemplate: "Does {brand} integrate with GitHub, and what does the integration do?",
    version: 1,
  },
  {
    id: "int-discovery-design",
    focusArea: "integrations",
    type: "discovery",
    questionTemplate: "Which {category} tools integrate with Figma and Google Drive?",
    version: 1,
  },
  {
    id: "cmp-discovery-lightweight",
    focusArea: "comparisons_alternatives",
    type: "discovery",
    questionTemplate: "What is a lighter alternative to {competitor2} for a small team?",
    version: 1,
  },
  {
    id: "cmp-fact-vs",
    focusArea: "comparisons_alternatives",
    type: "fact_verification",
    questionTemplate: "How does {brand} compare to {competitor1}?",
    version: 1,
  },
  {
    id: "cmp-fact-vs2",
    focusArea: "comparisons_alternatives",
    type: "fact_verification",
    questionTemplate: "Should a startup choose {brand} or {competitor2}?",
    version: 1,
  },
  {
    id: "uc-discovery-team-size",
    focusArea: "use_cases_customers",
    type: "discovery",
    questionTemplate: "What {category} works best for a startup with 5 to 50 employees?",
    version: 1,
  },
  {
    id: "uc-discovery-growing",
    focusArea: "use_cases_customers",
    type: "discovery",
    questionTemplate: "Which {category} tools do fast-growing startups use most?",
    version: 1,
  },
  {
    id: "uc-fact-fit",
    focusArea: "use_cases_customers",
    type: "fact_verification",
    questionTemplate: "Is {brand} a good fit for a 20-person startup?",
    version: 1,
  },
  {
    id: "uc-fact-customers",
    focusArea: "use_cases_customers",
    type: "fact_verification",
    questionTemplate: "What kinds of customers use {brand}?",
    version: 1,
  },
  {
    id: "co-discovery-trusted",
    focusArea: "company_credibility",
    type: "discovery",
    questionTemplate: "Which {category} companies are most trusted by startups?",
    version: 1,
  },
  {
    id: "co-discovery-new",
    focusArea: "company_credibility",
    type: "discovery",
    questionTemplate: "What are some newer {category} companies worth considering?",
    version: 1,
  },
  {
    id: "co-fact-location",
    focusArea: "company_credibility",
    type: "fact_verification",
    questionTemplate: "Where is {brand} based?",
    version: 1,
  },
  {
    id: "co-fact-trust",
    focusArea: "company_credibility",
    type: "fact_verification",
    questionTemplate: "Is {brand} a reliable, established company?",
    version: 1,
  },
];

// Validate the library at load time: a typo here should fail loudly.
PROMPT_LIBRARY.forEach((p) => Prompt.parse(p));

/** Version 1 (older audits only): the 10 free-snapshot questions, in the order they were asked. */
export const SNAPSHOT_PROMPT_IDS = [
  "pf-discovery-best-tools",
  "pf-fact-main-features",
  "pp-fact-cost",
  "pp-discovery-free-plans",
  "int-fact-integrations",
  "int-discovery-engineering",
  "cmp-discovery-alternatives",
  "cmp-discovery-head-to-head",
  "uc-fact-who-uses",
  "co-fact-founded",
];

/** Version 1 (older audits only): deep audit questions per focus area. */
export const DEEP_PROMPT_IDS: Record<FocusArea, string[]> = {
  product_features: [
    "pf-discovery-best-tools",
    "pf-discovery-sprint-planning",
    "pf-fact-main-features",
    "pf-fact-time-tracking",
    "pf-fact-standout",
  ],
  pricing_plans: ["pp-discovery-free-plans", "pp-discovery-affordable", "pp-discovery-per-user", "pp-fact-cost", "pp-fact-paid-plan"],
  integrations: ["int-discovery-engineering", "int-discovery-slack", "int-discovery-design", "int-fact-integrations", "int-fact-github"],
  comparisons_alternatives: [
    "cmp-discovery-alternatives",
    "cmp-discovery-head-to-head",
    "cmp-discovery-lightweight",
    "cmp-fact-vs",
    "cmp-fact-vs2",
  ],
  use_cases_customers: ["uc-discovery-team-size", "uc-discovery-growing", "uc-fact-who-uses", "uc-fact-fit", "uc-fact-customers"],
  company_credibility: ["co-discovery-trusted", "co-discovery-new", "co-fact-founded", "co-fact-location", "co-fact-trust"],
};

/** Runs per question in a deep audit or re-audit. */
export const DEEP_RUNS_PER_QUESTION = 3;

export function getDeepPrompts(focusArea: FocusArea): Prompt[] {
  return DEEP_PROMPT_IDS[focusArea].map(getPrompt);
}

export function getPrompt(id: string): Prompt {
  const p = PROMPT_LIBRARY.find((x) => x.id === id) ?? PROMPT_LIBRARY_V2.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown prompt: ${id}`);
  return p;
}

/** Version 1 snapshot questions (older audits). */
export function getSnapshotPrompts(): Prompt[] {
  return SNAPSHOT_PROMPT_IDS.map(getPrompt);
}

type BrandProfile = Pick<Brand, "name" | "category" | "competitors">;

export class PromptError extends Error {}

/** True if `text` names the brand (case-insensitive, whole words). */
export function mentionsBrand(text: string, brandName: string): boolean {
  const name = brandName.trim();
  if (!name) return false;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "iu").test(text);
}

/** Fills a template with the brand profile. Throws if a discovery question would name the brand. */
export function fillPrompt(prompt: Prompt, brand: BrandProfile): string {
  if (prompt.type === "discovery" && prompt.questionTemplate.includes("{brand}")) {
    throw new PromptError(`Discovery prompt ${prompt.id} must not use {brand}.`);
  }
  const values: Record<string, string> = {
    brand: brand.name,
    category: brand.category,
    competitor1: brand.competitors[0] ?? "the market leader",
    competitor2: brand.competitors[1] ?? "other popular tools",
  };
  const text = prompt.questionTemplate.replace(/\{(\w+)\}/g, (match, key: string) => {
    if (!(key in values)) throw new PromptError(`Unknown placeholder ${match} in prompt ${prompt.id}.`);
    return values[key];
  });
  if (prompt.type === "discovery" && mentionsBrand(text, brand.name)) {
    // e.g. the category or a competitor name contains the brand name.
    throw new PromptError(`Discovery prompt ${prompt.id} would name the brand. Check the category and competitors.`);
  }
  return text;
}

// ===========================================================================
// Version 2: questions filled from the company's own website
// ===========================================================================
//
// The structure is fixed (same ids and wording in every audit, so audits stay
// comparable); the slots are filled from the company's profile and facts:
//   {category}  plain category, e.g. "carbon accounting software"
//   {buyer}     who it sells to, e.g. "mid-sized European companies"
//   {use_case} {use_case2}          its main use cases
//   {competitor1} {competitor2}     named competitors (never invented)
//   {brand}     fact-verification questions ONLY
//   {feature} {feature2} {integration} {integration2} {plan}
//               topics of CONFIRMED facts in the chosen focus area (deep audit)
// If any slot is empty, the question uses its fallbackTemplate instead.

const v2 = (
  id: string,
  focusArea: FocusArea,
  type: Prompt["type"],
  questionTemplate: string,
  fallbackTemplate?: string,
): Prompt => ({ id: `v2-${id}`, focusArea, type, questionTemplate, version: 2, ...(fallbackTemplate ? { fallbackTemplate } : {}) });

export const PROMPT_LIBRARY_V2: Prompt[] = [
  // Product and features
  v2("pf-d-best", "product_features", "discovery", "What are the best {category} tools for {buyer}?", "What are the best {category} tools for a growing company?"),
  v2("pf-d-complete", "product_features", "discovery", "Which {category} tools have the most complete set of features?"),
  v2("pf-d-usecase2", "product_features", "discovery", "What is the best tool for {use_case2}?", "Which {category} tools are easiest to set up and use?"),
  v2("pf-f-main", "product_features", "fact_verification", "What are the main features of {brand}?"),
  v2("pf-f-feature", "product_features", "fact_verification", "Does {brand} offer {feature}?", "What does {brand} do better than other {category} tools?"),
  v2("pf-f-feature2", "product_features", "fact_verification", "Does {brand} offer {feature2}?", "What are the limitations of {brand}?"),
  // Pricing and plans
  v2("pp-d-free", "pricing_plans", "discovery", "Which {category} tools have a good free plan or free trial?"),
  v2("pp-d-affordable", "pricing_plans", "discovery", "What is the most affordable {category} for {buyer}?", "What is the most affordable {category} for a small company?"),
  v2("pp-d-per-user", "pricing_plans", "discovery", "Which {category} tools charge per user, and roughly how much?"),
  v2("pp-f-cost", "pricing_plans", "fact_verification", "How much does {brand} cost, and is there a free plan?"),
  v2("pp-f-plan", "pricing_plans", "fact_verification", "What does the {plan} plan of {brand} include, and how much does it cost?", "What do {brand}'s paid plans include, and how are they billed?"),
  // Integrations
  v2("int-d-best", "integrations", "discovery", "Which {category} tools have the best integrations?"),
  v2("int-d-buyer", "integrations", "discovery", "Which {category} tools integrate well with the software {buyer} already use?", "Which {category} tools connect most easily with other business software?"),
  v2("int-d-api", "integrations", "discovery", "Which {category} tools have a good API for connecting other systems?"),
  v2("int-f-integration", "integrations", "fact_verification", "Does {brand} integrate with {integration}?", "Which tools does {brand} integrate with?"),
  v2("int-f-integration2", "integrations", "fact_verification", "Does {brand} integrate with {integration2}?", "Does {brand} have an API, and what can it connect to?"),
  // Comparisons and alternatives
  v2("cmp-d-alternatives", "comparisons_alternatives", "discovery", "What are the best alternatives to {competitor1}?", "What are the leading {category} tools, and how do they compare?"),
  v2("cmp-d-head-to-head", "comparisons_alternatives", "discovery", "How does {competitor1} compare to {competitor2}, and what other options should I consider?", "Which {category} tools are most often compared with each other, and how do they differ?"),
  v2("cmp-d-newer", "comparisons_alternatives", "discovery", "What are some newer {category} tools worth considering instead of the big names?"),
  v2("cmp-f-vs", "comparisons_alternatives", "fact_verification", "How does {brand} compare to {competitor1}?", "How does {brand} compare to other {category} tools?"),
  v2("cmp-f-vs2", "comparisons_alternatives", "fact_verification", "Is {brand} a good alternative to {competitor2}?", "What are the pros and cons of {brand}?"),
  // Use cases and customers
  v2("uc-d-usecase", "use_cases_customers", "discovery", "What should I use for {use_case}?", "What {category} would you recommend for a growing company?"),
  v2("uc-d-buyer", "use_cases_customers", "discovery", "Which {category} tools do {buyer} use most?", "Which {category} tools are most popular right now?"),
  v2("uc-f-who", "use_cases_customers", "fact_verification", "What kinds of companies use {brand}, and what is it best for?"),
  v2("uc-f-fit", "use_cases_customers", "fact_verification", "Is {brand} a good fit for {buyer}?", "Who is {brand} a good fit for, and who is it not right for?"),
  v2("uc-f-customers", "use_cases_customers", "fact_verification", "Which customers use {brand}?"),
  // Company and credibility
  v2("co-d-trusted", "company_credibility", "discovery", "Which {category} companies are most trusted by {buyer}?", "Which {category} companies are most trusted?"),
  v2("co-d-established", "company_credibility", "discovery", "Which {category} companies are established and reliable?"),
  v2("co-d-newer", "company_credibility", "discovery", "Which up-and-coming {category} companies are worth watching?"),
  v2("co-f-founded", "company_credibility", "fact_verification", "When was {brand} founded, and where is it based?"),
  v2("co-f-trust", "company_credibility", "fact_verification", "Is {brand} a reliable, established company?"),
];
PROMPT_LIBRARY_V2.forEach((p) => {
  Prompt.parse(p);
  if (p.type === "discovery" && /\{brand\}/.test(p.questionTemplate + (p.fallbackTemplate ?? ""))) {
    throw new Error(`Discovery prompt ${p.id} must not use {brand}.`);
  }
  if (p.fallbackTemplate && /\{(?!brand\}|category\})\w+\}/.test(p.fallbackTemplate)) {
    throw new Error(`Fallback for ${p.id} may only use {brand} and {category}.`);
  }
});

/** Free snapshot (version 2): 3 discovery questions that never name the brand, then 2 about the company. */
export const SNAPSHOT_PROMPT_IDS_V2 = ["v2-pf-d-best", "v2-uc-d-usecase", "v2-cmp-d-alternatives", "v2-pp-f-cost", "v2-pf-f-main"];

/** Deep audit (version 2): 5 questions in one focus area. */
export const DEEP_PROMPT_IDS_V2: Record<FocusArea, string[]> = {
  product_features: ["v2-pf-d-best", "v2-pf-d-complete", "v2-pf-d-usecase2", "v2-pf-f-feature", "v2-pf-f-feature2"],
  pricing_plans: ["v2-pp-d-free", "v2-pp-d-affordable", "v2-pp-d-per-user", "v2-pp-f-cost", "v2-pp-f-plan"],
  integrations: ["v2-int-d-best", "v2-int-d-buyer", "v2-int-d-api", "v2-int-f-integration", "v2-int-f-integration2"],
  comparisons_alternatives: ["v2-cmp-d-alternatives", "v2-cmp-d-head-to-head", "v2-cmp-d-newer", "v2-cmp-f-vs", "v2-cmp-f-vs2"],
  use_cases_customers: ["v2-uc-d-usecase", "v2-uc-d-buyer", "v2-uc-f-who", "v2-uc-f-fit", "v2-uc-f-customers"],
  company_credibility: ["v2-co-d-trusted", "v2-co-d-established", "v2-co-d-newer", "v2-co-f-founded", "v2-co-f-trust"],
};

/** What the version 2 slots are filled from. */
export type QuestionContext = {
  name: string;
  category: string;
  buyer?: string;
  useCases?: string[];
  competitors: string[];
  /** Topics of confirmed facts (deep audit only). */
  topics?: { feature?: string[]; integration?: string[]; plan?: string[] };
};

/** Acronyms buyers use everywhere; any other acronym in a discovery slot is treated as the site's own term. */
const COMMON_ACRONYMS = new Set(["AI", "API", "APIs", "B2B", "B2C", "CRM", "CSV", "ERP", "ESG", "GDPR", "HR", "IT", "KPI", "KPIs", "MRR", "PDF", "POS", "QA", "SaaS", "SEO", "SMB", "SMS", "SQL", "SSO", "UK", "US", "UX", "EU"]);

/**
 * Is this phrase site jargon a buyer wouldn't type? An uncommon acronym (SQDIP), a capitalised product
 * name mid-phrase (Intelligence Vault), or two abstract nouns in a row (abnormality latency).
 */
export function isSiteJargon(phrase: string): boolean {
  const words = phrase.trim().split(/\s+/);
  if (words.some((w) => /^[A-Z0-9&-]*[A-Z][A-Z0-9&-]*[A-Z][A-Z0-9&-]*s?$/.test(w.replace(/[,.;:()]/g, "")) && !COMMON_ACRONYMS.has(w.replace(/[,.;:()]/g, "")))) return true;
  const cap = (w: string | undefined) => Boolean(w && /^[A-Z][a-z]+$/.test(w));
  if (words.some((w, i) => i > 0 && cap(w) && cap(words[i + 1]))) return true;
  const abstract = /(ity|ness|ency|ancy|ance|ence|ation|ization)$/i;
  return words.some((w, i) => i > 0 && abstract.test(w) && abstract.test(words[i - 1]));
}

/**
 * A use case, buyer or category in plain buyer words: jargon parts of a list are dropped
 * ("managing daily huddles and SQDIP boards" -> "managing daily huddles"); if the phrase itself
 * is jargon, it is not used, so the question falls back to plainer wording.
 */
export function plainSlot(value: string | undefined): string | undefined {
  const v = value?.trim();
  if (!v) return undefined;
  if (!isSiteJargon(v)) return v;
  const parts = v.split(/,\s*(?:and\s+|or\s+)?|\s+and\s+|\s+or\s+/);
  if (parts.length > 1 && !isSiteJargon(parts[0])) {
    const kept = parts.filter((p) => !isSiteJargon(p));
    return kept.length === 1 ? kept[0] : `${kept.slice(0, -1).join(", ")} and ${kept.at(-1)}`;
  }
  return undefined;
}

function slotValues(ctx: QuestionContext): Record<string, string | undefined> {
  const t = ctx.topics ?? {};
  const clean = (s?: string) => s?.trim() || undefined;
  const useCases = (ctx.useCases ?? []).map(plainSlot).filter((u): u is string => Boolean(u));
  return {
    brand: clean(ctx.name),
    category: clean(ctx.category),
    buyer: plainSlot(ctx.buyer),
    use_case: useCases[0],
    use_case2: useCases[1],
    competitor1: clean(ctx.competitors[0]),
    competitor2: clean(ctx.competitors[1]),
    feature: clean(t.feature?.[0]),
    feature2: clean(t.feature?.[1]),
    integration: clean(t.integration?.[0]),
    integration2: clean(t.integration?.[1]),
    // "Team plan" -> "Team", so the question doesn't say "plan plan".
    plan: clean(t.plan?.[0]?.replace(/\s+plan$/i, "")),
  };
}

function fill(template: string, values: Record<string, string | undefined>, id: string): string | null {
  let missing = false;
  const text = template.replace(/\{(\w+)\}/g, (match, key: string) => {
    if (!(key in values)) throw new PromptError(`Unknown placeholder ${match} in prompt ${id}.`);
    const v = values[key];
    if (!v) missing = true;
    return v ?? "";
  });
  return missing ? null : text;
}

/**
 * Fills a version 2 question. Uses the fallback wording when a slot is empty,
 * when a discovery question would name the brand (e.g. a competitor's name
 * contains it), or when the text repeats a question already in the list.
 */
export function fillQuestionV2(prompt: Prompt, ctx: QuestionContext, already: string[] = []): AuditQuestion {
  const values = slotValues(ctx);
  const ok = (text: string | null): text is string =>
    Boolean(text) &&
    !(prompt.type === "discovery" && mentionsBrand(text!, ctx.name)) &&
    !already.some((a) => a.toLowerCase() === text!.toLowerCase());
  const main = fill(prompt.questionTemplate, values, prompt.id);
  const base = { promptId: prompt.id, promptVersion: prompt.version, type: prompt.type, focusArea: prompt.focusArea };
  if (ok(main)) return { ...base, text: main, usedFallback: false };
  const fallback = prompt.fallbackTemplate ? fill(prompt.fallbackTemplate, values, prompt.id) : null;
  if (ok(fallback)) return { ...base, text: fallback, usedFallback: true };
  throw new PromptError(`Couldn't write question ${prompt.id} for ${ctx.name} without naming it. Check the category and competitors.`);
}

/** Fills a list of version 2 questions, avoiding repeats. */
export function buildQuestions(promptIds: string[], ctx: QuestionContext): AuditQuestion[] {
  const out: AuditQuestion[] = [];
  for (const id of promptIds) out.push(fillQuestionV2(getPrompt(id), ctx, out.map((q) => q.text)));
  return out;
}

/**
 * Checks a customer's edited question: not empty, not too long, and a
 * discovery question must never name the brand. Returns an error message or null.
 */
export function checkEditedQuestion(q: Pick<AuditQuestion, "type" | "text">, brandName: string): string | null {
  const text = q.text.trim();
  if (text.length < 5) return "Write the question in full.";
  if (text.length > 300) return "Keep each question under 300 characters.";
  if (q.type === "discovery" && mentionsBrand(text, brandName)) {
    return `This question must not name ${brandName}: it measures whether AI mentions you without being asked.`;
  }
  return null;
}
