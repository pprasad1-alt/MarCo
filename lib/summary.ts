/**
 * The summary box at the top of each report: up to 3 plain sentences built from
 * the results already computed (no new AI call). It leads with the competitor
 * headline when there is one, uses counts ("2 of 3"), and never claims cause or
 * improvement ("doubled", "caused", "proven", "guaranteed", "boost").
 */
import type { SnapshotResults } from "@/lib/results";
import type { FocusArea } from "@/lib/types";

export const BANNED_SUMMARY_WORDS = /\b(doubled|tripled|caused|causes|proven|proves|guarantee[sd]?|boost(ed|s)?|dominat\w*|skyrocket\w*)\b/i;

function list(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export type Summary = { sentences: string[]; startHereId: string | null };

/**
 * `assistant` is who gave the answers ("Gemini"). `confirmed` = facts were reviewed
 * (then "don't match facts you confirmed"; otherwise "don't match your website"). No hedging: a claim is only
 * counted here when a fact contradicts it.
 * `company`: write about the company by name instead of "you" (share links, read by someone else).
 */
export function buildSummary(results: SnapshotResults, opts: { assistant: string; confirmed: boolean; company?: string }): Summary {
  const sentences: string[] = [];
  const you = opts.company ?? "you";
  // Possessive of the company's name ("FlowOps'" / "Tally's").
  const your = opts.company ? (/s$/i.test(opts.company) ? `${opts.company}'` : `${opts.company}'s`) : "your";
  // In a sentence that already names the company: "its website".
  const itsWebsite = opts.company ? "its website" : "your website";
  const brand = results.competitors.find((c) => c.isBrand);
  const total = brand?.total ?? 0;

  // 1. Competitor headline: who AI named when buyers didn't ask about you.
  if (brand && total > 0) {
    const missed = total - brand.count;
    const rivals = results.competitors
      .filter((c) => !c.isBrand && c.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 2)
      .map((c) => c.name);
    if (missed > 0 && rivals.length) {
      sentences.push(`${opts.assistant} named ${list(rivals)} but not ${you} in ${missed} of ${total} answers to questions that don't name ${you}.`);
    } else if (missed > 0) {
      sentences.push(`${opts.assistant} left ${you} out of ${missed} of ${total} answers to questions that don't name ${you}.`);
    } else {
      sentences.push(`${opts.assistant} included ${you} in ${brand.count} of ${total} answers to questions that don't name ${you}.`);
    }
  }

  // 2. Accuracy.
  const all = results.answers.flatMap((a) => a.findings);
  const inaccurate = all.filter((f) => f.kind === "inaccurate" || f.kind === "partly_accurate").length;
  const claims = all.filter((f) => f.kind === "inaccurate" || f.kind === "partly_accurate" || f.kind === "accurate").length;
  if (inaccurate > 0) {
    sentences.push(
      `${inaccurate} ${plural(inaccurate, "claim", "claims")} about ${you} ${plural(inaccurate, "doesn't", "don't")} match ${opts.confirmed ? "facts you confirmed" : itsWebsite}.`,
    );
  } else if (claims > 0) {
    sentences.push(`All ${claims} checked ${plural(claims, "claim", "claims")} about ${you} matched ${opts.confirmed ? "facts you confirmed" : itsWebsite}.`);
  }

  // 3. A different product with the same name, or what's missing. ("Couldn't check" never appears in a summary.)
  const confusedAnswers = results.answers.filter((a) => a.findings.some((f) => f.kind === "brand_confusion")).length;
  const coverage = all.filter((f) => f.kind === "coverage_gap").length;
  if (confusedAnswers > 0) {
    sentences.push(`In ${confusedAnswers} ${plural(confusedAnswers, "answer", "answers")}, ${opts.assistant} may have described a different product with ${opts.company ? `the name ${opts.company}` : "your name"}.`);
  } else if (coverage > 0) {
    sentences.push(`${coverage} ${plural(coverage, "answer", "answers")} left out something ${your} website says.`);
  }

  return { sentences: sentences.slice(0, 3), startHereId: results.topFindings[0]?.id ?? null };
}

/** One assistant's results in a manually collected sample, for the combined summary. */
export type AssistantResults = { label: string; results: SnapshotResults };

const join = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/**
 * The sample report's summary: up to 3 sentences comparing the assistants by counts.
 * Mentions first, then which assistant's claims matched the facts, then brand confusion
 * or left-out facts. Never a combined score.
 */
/** One word for a focus area, as in "2 pricing claims". */
const TOPIC_WORD: Partial<Record<FocusArea, string>> = {
  pricing_plans: "pricing",
  product_features: "feature",
  integrations: "integration",
};

export function buildSampleSummary(assistants: AssistantResults[], brandName: string): Summary {
  const sentences: string[] = [];
  const kinds = (a: AssistantResults, kind: string) => a.results.answers.flatMap((v) => v.findings).filter((f) => f.kind === kind);

  // 1. Mentions in answers to questions that don't name the brand.
  const mentions = assistants.map((a) => {
    const row = a.results.competitors.find((c) => c.isBrand);
    return { label: a.label, count: row?.count ?? 0, total: row?.total ?? 0 };
  });
  if (mentions.length && mentions.every((m) => m.total > 0)) {
    const all = mentions.every((m) => m.count === m.total && m.total === mentions[0].total);
    sentences.push(
      all
        ? `${join(mentions.map((m) => m.label))} all named ${brandName} in ${mentions[0].count} of ${mentions[0].total} answers to questions that don't name it.`
        : `${brandName} was named in ${mentions.map((m) => `${m.count} of ${m.total} ${m.label} answers`).join(", ")} to questions that don't name it.`,
    );
  }

  // 2. Claims checked against the facts.
  const checked = assistants.map((a) => {
    const wrong = [...kinds(a, "inaccurate"), ...kinds(a, "partly_accurate")];
    // "pricing claims" when every wrong claim is about the same topic.
    const areas = new Set(wrong.map((f) => f.focusArea));
    const topic = areas.size === 1 ? TOPIC_WORD[[...areas][0]] : undefined;
    return { label: a.label, accurate: kinds(a, "accurate").length, wrong: wrong.length, partly: kinds(a, "partly_accurate").length, topic };
  });
  const clean = checked.filter((c) => c.accurate > 0 && c.wrong === 0).map((c) => c.label);
  const conflicts = checked.filter((c) => c.wrong > 0);
  if (clean.length || conflicts.length) {
    const parts: string[] = [];
    if (clean.length) parts.push(`${join(clean)} matched every checked fact`);
    if (conflicts.length) parts.push(conflicts.map((c) => `${c.label} got ${c.wrong}${c.topic ? ` ${c.topic}` : ""} ${plural(c.wrong, "claim", "claims")} wrong${c.partly ? `, ${c.partly === c.wrong ? (c.wrong === 1 ? "partly" : "all partly") : `${c.partly} of them partly`}` : ""}`).join("; "));
    sentences.push(`${parts.join(". ")}.`);
  }

  // 3. A different product with the same name, else facts left out.
  const confused = assistants
    .map((a) => {
      const f = kinds(a, "brand_confusion")[0];
      if (!f) return null;
      const other = f.quote.match(new RegExp(`\\b(${brandName}[\\p{L}\\p{N}]+)`, "u"))?.[1];
      return `${a.label} described ${other ?? `a different product named ${brandName}`} in its answer about “${f.question}”`;
    })
    .filter((s): s is string => Boolean(s));
  if (confused.length) {
    sentences.push(`${confused.join("; ")}.`);
  } else {
    const gaps = assistants.map((a) => ({ label: a.label, n: kinds(a, "coverage_gap").length })).filter((g) => g.n > 0);
    if (gaps.length) sentences.push(`${gaps.map((g) => `${g.label} left out ${g.n} ${plural(g.n, "fact", "facts")}`).join(", ")} that ${brandName}'s website states.`);
  }

  return { sentences: sentences.slice(0, 3), startHereId: null };
}
