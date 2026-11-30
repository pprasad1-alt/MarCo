/**
 * The summary box at the top of each report: up to 3 plain sentences built from
 * the results already computed (no new AI call). It leads with the competitor
 * headline when there is one, uses counts ("2 of 3"), and never claims cause or
 * improvement ("doubled", "caused", "proven", "guaranteed", "boost").
 */
import type { SnapshotResults } from "@/lib/results";

export const BANNED_SUMMARY_WORDS = /\b(doubled|tripled|caused|causes|proven|proves|guarantee[sd]?|boost(ed|s)?|dominat\w*|skyrocket\w*)\b/i;

function list(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export type Summary = { sentences: string[]; startHereId: string | null };

/**
 * `assistant` is who gave the answers ("Gemini"). `confirmed` = facts were reviewed
 * (then "conflict with your confirmed facts"; otherwise "may conflict with your website").
 */
export function buildSummary(results: SnapshotResults, opts: { assistant: string; confirmed: boolean }): Summary {
  const sentences: string[] = [];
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
      sentences.push(`${opts.assistant} named ${list(rivals)} but not you in ${missed} of ${total} answers to questions that don't name you.`);
    } else if (missed > 0) {
      sentences.push(`${opts.assistant} left you out of ${missed} of ${total} answers to questions that don't name you.`);
    } else {
      sentences.push(`${opts.assistant} included you in ${brand.count} of ${total} answers to questions that don't name you.`);
    }
  }

  // 2. Accuracy.
  const all = results.answers.flatMap((a) => a.findings);
  const inaccurate = all.filter((f) => f.kind === "inaccurate").length;
  const claims = all.filter((f) => f.kind === "inaccurate" || f.kind === "accurate" || f.kind === "unverifiable").length;
  if (inaccurate > 0) {
    sentences.push(
      `${inaccurate} ${plural(inaccurate, "claim", "claims")} about you ${opts.confirmed ? plural(inaccurate, "conflicts", "conflict") + " with facts you confirmed" : plural(inaccurate, "may conflict", "may conflict") + " with your website"}.`,
    );
  } else if (claims > 0) {
    sentences.push(`None of the ${claims} ${plural(claims, "claim", "claims")} about you ${opts.confirmed ? "conflicted with facts you confirmed" : "appeared to conflict with your website"}.`);
  }

  // 3. A different product with the same name, or what's missing or unchecked.
  const confusedAnswers = results.answers.filter((a) => a.findings.some((f) => f.kind === "brand_confusion")).length;
  const coverage = all.filter((f) => f.kind === "coverage_gap").length;
  const unverifiable = all.filter((f) => f.kind === "unverifiable").length;
  if (confusedAnswers > 0) {
    sentences.push(`In ${confusedAnswers} ${plural(confusedAnswers, "answer", "answers")}, ${opts.assistant} may have described a different product with your name.`);
  } else if (coverage > 0) {
    sentences.push(`${coverage} ${plural(coverage, "answer", "answers")} left out something your website says.`);
  } else if (unverifiable > 0) {
    sentences.push(`${unverifiable} ${plural(unverifiable, "claim", "claims")} couldn't be checked against your website.`);
  }

  return { sentences: sentences.slice(0, 3), startHereId: results.topFindings[0]?.id ?? null };
}
