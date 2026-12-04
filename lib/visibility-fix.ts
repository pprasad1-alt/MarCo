/**
 * Visibility-gap corrections: where the brand was left out of a buyer question.
 * (a) the third-party pages the AI cited most for that question (grouped by website, top 5),
 * (b) a specific on-site page to create, named from the question type, and
 * (c) the draft of that page's intro section (written from confirmed facts by lib/draft-writer.ts).
 */
import { groupSources } from "@/lib/answer-format";
import type { AuditRun, Brand, Fact } from "@/lib/types";

export type CitedListing = { domain: string; href: string | null; answers: number };

const hostOf = (url: string | null | undefined): string | null => {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "").toLowerCase() : null;
  } catch {
    return null;
  }
};

/** Websites that belong to the brand: its own address and the pages its facts came from. */
export function ownHosts(brand: Pick<Brand, "url">, facts: Pick<Fact, "sourceUrl">[]): Set<string> {
  const hosts = [brand.url, ...facts.map((f) => f.sourceUrl)].map(hostOf).filter((h): h is string => Boolean(h));
  return new Set(hosts);
}

const isOwn = (label: string, own: Set<string>) => {
  const l = label.toLowerCase().replace(/^www\./, "");
  return [...own].some((h) => l === h || l.endsWith(`.${h}`));
};

/**
 * Third-party websites the AI cited in these answers, most-cited first (counted once per answer),
 * top 5. Grounding redirect links are grouped by the website name Gemini returns as the title.
 */
export function citedListings(runs: Pick<AuditRun, "rawCitations">[], own: Set<string>, limit = 5): CitedListing[] {
  const tally = new Map<string, CitedListing>();
  for (const run of runs) {
    for (const g of groupSources(run.rawCitations)) {
      if (isOwn(g.label, own) || !/\./.test(g.label)) continue;
      const key = g.label.toLowerCase();
      const t = tally.get(key);
      if (t) t.answers += 1;
      else tally.set(key, { domain: g.label, href: g.href, answers: 1 });
    }
  }
  return [...tally.values()].sort((a, b) => b.answers - a.answers || a.domain.localeCompare(b.domain)).slice(0, limit);
}

/** The first, plainest buyer group: "plant managers, operations leaders, …" -> "plant managers". */
export function shortBuyer(buyer: string | undefined): string | null {
  const first = buyer?.split(/,|\band\b|\bor\b|;/i)[0]?.trim().replace(/^(the|a|an)\s+/i, "");
  return first && first.split(/\s+/).length <= 4 ? first : null;
}

/** A specific page on the company's site that would answer this discovery question. */
export function onSitePage(promptId: string, brand: Pick<Brand, "name" | "category" | "buyer" | "useCases" | "competitors">): string {
  const name = brand.name;
  const buyer = shortBuyer(brand.buyer);
  const forBuyer = buyer ? `A “${name} for ${buyer}” page that answers this question` : `A “Who ${name} is for” page that answers this question`;
  const useCase = (i: number) => brand.useCases?.[i];
  switch (promptId) {
    case "pf-d-complete":
      return `A “${name} features” page that lists every feature in plain text`;
    case "pf-d-usecase2":
      return useCase(1) ? `A “${name} for ${useCase(1)}” page that answers this question` : forBuyer;
    case "uc-d-usecase":
      return useCase(0) ? `A “${name} for ${useCase(0)}” page that answers this question` : forBuyer;
    case "pp-d-free":
    case "pp-d-affordable":
    case "pp-d-per-user":
      return `A pricing page that answers this question, with plans and prices in plain text`;
    case "int-d-best":
    case "int-d-buyer":
    case "int-d-api":
      return `An “${name} integrations” page that lists each integration by name`;
    case "cmp-d-alternatives":
    case "cmp-d-head-to-head":
      return brand.competitors[0]
        ? `A “${name} vs ${brand.competitors[0]}” comparison page`
        : `A page comparing ${name} with other ${brand.category} tools`;
    case "cmp-d-newer":
      return `A page comparing ${name} with other ${brand.category} tools`;
    case "co-d-trusted":
    case "co-d-established":
    case "co-d-newer":
      return `An About page that says who ${name} is, who it serves and who backs it`;
    default:
      return forBuyer;
  }
}
