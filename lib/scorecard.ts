/**
 * Scorecard (CLAUDE.md "Scorecard"): separate metrics, counts shown with rates,
 * and NO combined score.
 */
import { namedBrandsOf } from "@/lib/named-brands";
import { mentionsBrand } from "@/lib/prompts";
import type { AuditRun, Claim, Gap, Prompt } from "@/lib/types";

export type Metric = {
  id: string;
  label: string;
  count: number;
  /** 0 = nothing to measure (shown as N/A). */
  total: number;
  explanation: string;
  howCalculated: string;
  notApplicableReason?: string;
  /** Small secondary line under the explanation, e.g. "Any source listed: 4 of 5". */
  secondary?: string;
};

/** How often each competitor (and the brand itself) was named in discovery answers. */
/** `named`: the row comes from the brands AI named most often (no confirmed competitors). */
export type CompetitorMention = { name: string; count: number; total: number; isBrand: boolean; named?: boolean };

export type ScorecardInput = {
  runs: AuditRun[];
  promptFor: (run: AuditRun) => Prompt;
  claims: Claim[];
  gaps: Gap[];
  competitors: string[];
  brandName?: string;
  /** Hostnames that count as the company's own website (e.g. its domain and the pages facts came from). */
  ownHosts?: string[];
};

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** Does this answer cite the company's own website? (Subdomains count.) */
export function citesOwnSite(run: AuditRun, ownHosts: string[]): boolean {
  const own = ownHosts.map((h) => h.toLowerCase().replace(/^www\./, ""));
  const matches = (h: string | null) => Boolean(h) && own.some((o) => h === o || h!.endsWith(`.${o}`));
  return run.rawCitations.some((c) => {
    // Google grounding returns redirect links with the site's domain as the title.
    const titleHost = c.title && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(c.title.trim()) ? c.title.trim().toLowerCase().replace(/^www\./, "") : null;
    return matches(hostOf(c.url)) || matches(titleHost);
  });
}

/**
 * Each competitor, plus the brand itself, with how many discovery answers named it.
 * A competitor named in the question itself ("alternatives to Asana") isn't counted
 * for that answer: the answer naming it says nothing about whether AI includes it.
 */
export function competitorMentions({ runs, promptFor, gaps, competitors, brandName }: ScorecardInput): CompetitorMention[] {
  const discovery = runs.filter((r) => r.status === "completed" && r.answer && promptFor(r).type === "discovery");
  const rows: CompetitorMention[] = competitors.map((name) => {
    const fair = discovery.filter((r) => !mentionsBrand(r.promptText, name));
    return { name, count: fair.filter((r) => mentionsBrand(r.answer ?? "", name)).length, total: fair.length, isBrand: false };
  });
  if (competitors.length === 0) {
    // No confirmed competitors: the 5 brands AI named most often in discovery answers.
    const tally = new Map<string, { name: string; runs: Set<string> }>();
    for (const r of discovery) {
      for (const name of namedBrandsOf(r)) {
        if (brandName && (mentionsBrand(name, brandName) || mentionsBrand(brandName, name))) continue;
        const key = name.toLowerCase();
        const t = tally.get(key) ?? { name, runs: new Set<string>() };
        t.runs.add(r.id);
        tally.set(key, t);
      }
    }
    const top = [...tally.values()].sort((a, b) => b.runs.size - a.runs.size || a.name.localeCompare(b.name)).slice(0, 5);
    for (const t of top) rows.push({ name: t.name, count: t.runs.size, total: discovery.length, isBrand: false, named: true });
  }
  if (brandName) {
    rows.push({
      name: brandName,
      // Same rule as the unaided mention rate: no visibility gap = the brand was included.
      count: discovery.filter((r) => !gaps.some((g) => g.auditRunId === r.id && g.type === "visibility")).length,
      total: discovery.length,
      isBrand: true,
    });
  }
  return rows;
}

export function computeScorecard({ runs, promptFor, claims, gaps, ownHosts = [] }: ScorecardInput): Metric[] {
  const completed = runs.filter((r) => r.status === "completed" && r.answer);
  const discovery = completed.filter((r) => promptFor(r).type === "discovery");
  const factQs = completed.filter((r) => promptFor(r).type === "fact_verification");
  const gapsFor = (r: AuditRun, type: Gap["type"]) => gaps.some((g) => g.auditRunId === r.id && g.type === type);

  const mentioned = discovery.filter((r) => !gapsFor(r, "visibility")).length;

  // Only claims checked against CONFIRMED facts count toward verified accuracy.
  // Passages about a different product with the same name (brand confusion) aren't claims about you.
  const aboutYou = claims.filter((c) => c.label !== "brand_confusion");
  const verifiable = aboutYou.filter((c) => !c.potential && c.label !== "unverifiable");
  const verifiedAccurate = verifiable.filter((c) => c.label === "accurate").length;

  const unsupported = aboutYou.filter((c) => c.label === "unverifiable").length;
  const withCoverageGap = factQs.filter((r) => gapsFor(r, "coverage")).length;
  const anySource = (rs: AuditRun[]) => rs.filter((r) => r.rawCitations.length > 0).length;
  const ownSite = (rs: AuditRun[]) => rs.filter((r) => citesOwnSite(r, ownHosts)).length;

  return [
    {
      id: "unaided-mention",
      label: "Unaided brand mention rate",
      count: mentioned,
      total: discovery.length,
      explanation: "Buyer questions where the AI mentioned you without being asked about you.",
      howCalculated:
        "Discovery and comparison answers that name your company, divided by all discovery and comparison answers. These questions never mention your company.",
    },
    {
      id: "verified-accuracy",
      label: "Verified claim accuracy",
      count: verifiedAccurate,
      total: verifiable.length,
      explanation: "Claims about you that match your confirmed facts.",
      howCalculated: "Accurate claims divided by all claims checked against facts you have confirmed.",
      notApplicableReason: "N/A until you confirm your facts. Snapshot findings are potential, not verified.",
    },
    {
      id: "unsupported-claims",
      label: "Unsupported claims",
      count: unsupported,
      total: aboutYou.length,
      explanation: "Claims about you that we couldn't check against your website.",
      howCalculated: "Claims with no matching fact on your website, divided by all claims the AI made about you.",
      notApplicableReason: "The AI made no claims about you.",
    },
    {
      id: "coverage-gaps",
      label: "Answers with coverage gaps",
      count: withCoverageGap,
      total: factQs.length,
      explanation: "Answers about you that left out a relevant fact. A missing detail, not an error.",
      howCalculated:
        "Fact questions whose answer missed at least one fact relevant to that question, divided by all fact questions.",
    },
    {
      id: "citations-discovery",
      label: "Cited your website: discovery questions",
      count: ownSite(discovery),
      total: discovery.length,
      explanation: "Discovery answers that cited a page on your website.",
      howCalculated:
        "Discovery and comparison answers that listed at least one page from your own website as a source, divided by all of them. No citations means evidence is unavailable, not that the answer is wrong.",
      secondary: `Any source listed: ${anySource(discovery)} of ${discovery.length}`,
    },
    {
      id: "citations-fact",
      label: "Cited your website: fact questions",
      count: ownSite(factQs),
      total: factQs.length,
      explanation: "Answers about you that cited a page on your website.",
      howCalculated:
        "Fact-verification answers that listed at least one page from your own website as a source, divided by all of them. No citations means evidence is unavailable, not that the answer is wrong.",
      secondary: `Any source listed: ${anySource(factQs)} of ${factQs.length}`,
    },
  ];
}

/**
 * The scorecard as four plain questions (CLAUDE.md "Scorecard"), each answered with a count.
 * Separate measures, never combined. "Couldn't check" counts only go into the info tips.
 */
export type PlainScorecard = {
  /** Does AI recommend the company when buyers don't name it? Discovery answers that named it. */
  recommend: { count: number; total: number };
  /** Does AI get the company's facts right? Claims checked against a fact (unconfirmed facts count before confirmation). */
  facts: { matched: number; partly: number; wrong: number; checked: number; couldntCheck: number; confirmed: boolean; factsExist: boolean };
  /** Does AI leave out anything important? Fact answers that left out a relevant fact. */
  leftOut: { count: number; total: number };
  /** Does AI use the company's website as a source? One measure, split by question type in the tip. */
  sources: { count: number; total: number; discovery: { count: number; total: number }; fact: { count: number; total: number }; anySource: number };
  /** The company's website host, e.g. "tally.so", when known. */
  site: string | null;
};

export function computePlainScorecard(
  input: ScorecardInput & { site?: string | null; factsExist?: boolean },
): PlainScorecard {
  const { runs, promptFor, claims, gaps, ownHosts = [] } = input;
  const completed = runs.filter((r) => r.status === "completed" && r.answer);
  const discovery = completed.filter((r) => promptFor(r).type === "discovery");
  const factQs = completed.filter((r) => promptFor(r).type === "fact_verification");
  const gapsFor = (r: AuditRun, type: Gap["type"]) => gaps.some((g) => g.auditRunId === r.id && g.type === type);
  // Passages about a different product with the same name aren't claims about the company.
  const about = claims.filter((c) => c.label !== "brand_confusion");
  const checked = about.filter((c) => c.label === "accurate" || c.label === "partly_accurate" || c.label === "inaccurate");
  const ownSite = (rs: AuditRun[]) => rs.filter((r) => citesOwnSite(r, ownHosts)).length;
  return {
    recommend: { count: discovery.filter((r) => !gapsFor(r, "visibility")).length, total: discovery.length },
    facts: {
      matched: checked.filter((c) => c.label === "accurate").length,
      partly: checked.filter((c) => c.label === "partly_accurate").length,
      wrong: checked.filter((c) => c.label === "inaccurate").length,
      checked: checked.length,
      couldntCheck: about.filter((c) => c.label === "unverifiable").length,
      // "Verified" only once every checked claim was compared with a fact the company confirmed.
      confirmed: checked.length > 0 && checked.every((c) => !c.potential),
      factsExist: input.factsExist ?? checked.length > 0,
    },
    leftOut: { count: factQs.filter((r) => gapsFor(r, "coverage")).length, total: factQs.length },
    sources: {
      count: ownSite([...discovery, ...factQs]),
      total: discovery.length + factQs.length,
      discovery: { count: ownSite(discovery), total: discovery.length },
      fact: { count: ownSite(factQs), total: factQs.length },
      anySource: [...discovery, ...factQs].filter((r) => r.rawCitations.length > 0).length,
    },
    site: input.site ?? null,
  };
}
