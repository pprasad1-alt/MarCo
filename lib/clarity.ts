/**
 * Brand-name clarity check (deep audits only): two extra questions, asked once each.
 *   "What is {brand}?"                  does the name alone lead AI to this company?
 *   "What is {brand}, the {category}?"  does it once the category is given?
 * Each answer is read by fixed rules in code (no extra AI call): does it describe this company
 * (its website, or its category), does it name other products containing the brand name
 * ("TallyPrime" for Tally), does it say the name is ambiguous, or that it found nothing.
 * The result is a POTENTIAL brand-confusion risk, never an error about the company.
 */
import type { Brand, ClarityAnswer, ClarityReport, RawCitation } from "@/lib/types";
import { mentionsBrand } from "@/lib/prompts";

export type ClarityKind = ClarityAnswer["kind"];

export function clarityQuestions(brand: Pick<Brand, "name" | "category">): { kind: ClarityKind; question: string }[] {
  const category = brand.category.trim().replace(/[.?!]+$/, "");
  return [
    { kind: "plain", question: `What is ${brand.name}?` },
    { kind: "category", question: `What is ${brand.name}, the ${category}?` },
  ];
}

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};

/** Generic words that don't tell one kind of product from another. */
const GENERIC = new Set(["software", "tool", "tools", "platform", "app", "apps", "solution", "solutions", "service", "services", "online", "based", "cloud", "with", "for", "and", "the"]);
const categoryWords = (category: string) =>
  category
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 4 && !GENERIC.has(w));

const AMBIGUOUS =
  /\b(?:could|can|may|might) (?:also )?refer to\b|\bseveral (?:different )?(?:things|products|companies|tools|meanings)\b|\bmultiple (?:things|products|companies|tools|meanings)\b|\bwhich one (?:do )?you mean\b|\bdid you mean\b|\bdepending on (?:the )?context\b/i;
const NOT_FOUND =
  /\b(?:couldn['’]?t|could not|can['’]?t|cannot|unable to|wasn['’]?t able to) find\b|\bno (?:reliable |specific )?information\b|\bnot (?:aware of|familiar with)\b|\bdon['’]?t have (?:any )?(?:reliable |specific )?information\b/i;

/** Other names that contain the brand name as part of a longer word, e.g. "TallyPrime" for "Tally". */
export function otherNamesIn(answer: string, brandName: string): string[] {
  const name = brandName.trim();
  if (!name || /\s/.test(name)) return [];
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(\\p{L}*${escaped}\\p{L}*)(?![\\p{L}\\p{N}])`, "giu");
  const own = new Set([name.toLowerCase(), `${name.toLowerCase()}s`]);
  const found = new Map<string, string>();
  for (const m of answer.matchAll(re)) {
    const word = m[1];
    if (own.has(word.toLowerCase()) || !/^\p{Lu}/u.test(word)) continue;
    if (!found.has(word.toLowerCase())) found.set(word.toLowerCase(), word);
  }
  return [...found.values()].slice(0, 5);
}

/** Reads one clarity answer by rule. */
export function readClarityAnswer(
  input: { kind: ClarityKind; question: string; answer: string; citations: RawCitation[]; modelId: string | null },
  brand: Pick<Brand, "name" | "category" | "url">,
): ClarityAnswer {
  const text = input.answer;
  const ownHost = host(brand.url);
  const citesSite = Boolean(ownHost) && (input.citations.some((c) => host(c.url) === ownHost || host(c.url).endsWith(`.${ownHost}`)) || text.toLowerCase().includes(ownHost));
  const words = categoryWords(brand.category);
  // For the category question the answer may just echo the question, so it needs most of the category words.
  const lower = text.toLowerCase();
  const hits = words.filter((w) => lower.includes(w)).length;
  const needed = input.kind === "category" ? Math.max(1, Math.ceil(words.length * 0.75)) : Math.max(1, Math.ceil(words.length / 2));
  const notFound = NOT_FOUND.test(text);
  const describesCompany = !notFound && mentionsBrand(text, brand.name) && (citesSite || (words.length > 0 && hits >= needed));
  return {
    kind: input.kind,
    question: input.question,
    answer: text,
    citations: input.citations,
    modelId: input.modelId,
    describesCompany,
    otherNames: otherNamesIn(text, brand.name),
    ambiguous: AMBIGUOUS.test(text),
    notFound,
  };
}

/**
 * Risk by rule, once both answers are in:
 *   high    neither answer describes the company
 *   medium  only one does, or the name alone brings up other products or an "it could mean…" answer
 *   low     both describe the company, with no other names or ambiguity
 */
export function clarityRisk(answers: ClarityAnswer[]): ClarityReport["risk"] {
  const plain = answers.find((a) => a.kind === "plain");
  const category = answers.find((a) => a.kind === "category");
  if (!plain || !category) return null;
  const described = [plain, category].filter((a) => a.describesCompany).length;
  if (described === 0) return "high";
  if (described === 1) return "medium";
  if (plain.otherNames.length > 0 || plain.ambiguous) return "medium";
  return "low";
}

export const CLARITY_RISK_LABELS: Record<NonNullable<ClarityReport["risk"]>, string> = {
  low: "Low risk of a name mix-up",
  medium: "Some risk of a name mix-up",
  high: "High risk of a name mix-up",
};

/** Plain-language finding for the report. */
export function claritySummary(report: ClarityReport, brandName: string): string {
  const plain = report.answers.find((a) => a.kind === "plain");
  const category = report.answers.find((a) => a.kind === "category");
  if (!plain || !category || !report.risk) return "This check didn't finish.";
  const others = [...new Set(report.answers.flatMap((a) => a.otherNames))];
  const parts: string[] = [];
  parts.push(
    plain.describesCompany
      ? `Asked “What is ${brandName}?”, the AI described your company.`
      : plain.notFound
        ? `Asked “What is ${brandName}?”, the AI said it couldn't find it.`
        : `Asked “What is ${brandName}?”, the AI didn't clearly describe your company.`,
  );
  if (plain.ambiguous) parts.push("It said the name could mean more than one thing.");
  if (others.length) parts.push(`It also named ${others.join(", ")}, which may be a different product or company.`);
  parts.push(
    category.describesCompany
      ? "Once the category was added, it described your company."
      : "Even with the category added, it didn't clearly describe your company.",
  );
  return parts.join(" ");
}

/** What to do, always the same three steps; "No correction recommended" when the risk is low. */
export function clarityRecommendation(report: ClarityReport, brand: Pick<Brand, "name" | "category">, hasOrganizationData: boolean | null) {
  const steps = [
    `Homepage: say what ${brand.name} is in one plain sentence near the top, for example “${brand.name} is ${/^[aeiou]/i.test(brand.category) ? "an" : "a"} ${brand.category} for …”.`,
    `About page: repeat the same sentence, with your full company name and website address.`,
    hasOrganizationData === true
      ? "Organization structured data: already found on your homepage. Check its name, url and description match the sentence above."
      : `Organization structured data: add it to your homepage (schema.org Organization with name, url, description and sameAs links to your profiles)${hasOrganizationData === false ? "; MarCo didn't find it on your homepage" : ""}.`,
  ];
  return {
    outcome: report.risk === "low" ? ("no_correction" as const) : ("investigate" as const),
    heading: report.risk === "low" ? "No correction recommended" : "Make your name unmistakable",
    steps,
  };
}

/** Mock answers for the FlowOps fixture: the name alone brings up other things; with the category it is clear. */
export function mockClarityAnswer(kind: ClarityKind, brand: Pick<Brand, "name" | "category" | "url">): { answer: string; citations: RawCitation[]; modelId: string } {
  const n = brand.name;
  if (kind === "plain") {
    return {
      answer:
        `“${n}” can refer to a few different things. In software teams, “flow operations” is sometimes shortened to ${n} when people talk about managing work in progress. ` +
        `${n}Hub is an unrelated automation consultancy. ` +
        `There is also ${n}, a ${brand.category} tool, though there is limited information about it.`,
      citations: [{ url: "https://example.com/flow-operations-glossary", title: "Flow operations glossary" }],
      modelId: "mock-fixture",
    };
  }
  return {
    answer: `${n} is ${brand.category} built for fast-growing teams. It lets teams plan projects, track tasks and see progress in one place, with a free plan and paid plans per user.`,
    citations: [{ url: brand.url, title: `${n} homepage` }],
    modelId: "mock-fixture",
  };
}
