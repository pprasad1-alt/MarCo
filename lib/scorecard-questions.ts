/**
 * The scorecard's four plain questions, worded for the page. Display only: every number
 * comes from computePlainScorecard. Always in the third person ("Tally", "tally.so"), so
 * the same text works on owner pages, the sample and share links. "Verified" only once the
 * company has confirmed its facts; "Couldn't check" only in the info tips.
 */
import type { MetricTone } from "@/lib/metric-tone";
import type { PlainScorecard } from "@/lib/scorecard";

export type ScorecardQuestion = {
  id: "recommend" | "facts" | "left-out" | "sources";
  question: string;
  /** The big number, e.g. "60 of 60". Never "N/A" when facts exist. */
  value: string;
  /** e.g. 100 for "100%"; null when there is nothing to divide. */
  rate: number | null;
  /** One plain sentence answering the question. */
  answer: string;
  /** Second line when there's more to say (e.g. "1 inaccurate · 1 partly accurate"). */
  detail?: string;
  /** How it's counted, plus Couldn't check counts and splits. */
  tip: string;
  tone: MetricTone;
};

const rate = (count: number, total: number) => (total ? Math.round((count / total) * 100) : null);
const of = (count: number, total: number) => `${count} of ${total}`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function scorecardQuestions(p: PlainScorecard, company: string): ScorecardQuestion[] {
  const site = p.site ?? `${company}'s website`;
  const r = p.recommend;
  const f = p.facts;
  const l = p.leftOut;
  const s = p.sources;
  const issues = [f.wrong ? `${f.wrong} inaccurate` : "", f.partly ? `${f.partly} partly accurate` : ""].filter(Boolean).join(" · ");
  const against = f.confirmed ? `${company}'s confirmed facts` : site;
  return [
    {
      id: "recommend",
      question: `Does AI recommend ${company} when buyers don't name it?`,
      value: of(r.count, r.total),
      rate: rate(r.count, r.total),
      answer:
        r.total === 0
          ? "No questions of this kind were asked."
          : r.count === r.total
            ? `Yes. Named in every answer to questions that don't name ${company}.`
            : r.count === 0
              ? `No. Not named in any of the ${r.total} answers.`
              : `Named in ${of(r.count, r.total)} answers to questions that don't name ${company}.`,
      tip: `Discovery and comparison questions never name ${company}. This counts the answers that named ${company}, out of all of them. Not being named is a gap, not an error.`,
      tone: r.total === 0 ? "neutral" : r.count === r.total ? "accurate" : "visibility_gap",
    },
    {
      id: "facts",
      question: `Does AI get ${company}'s facts right?`,
      value: f.checked ? of(f.matched, f.checked) : "0",
      rate: rate(f.matched, f.checked),
      answer: f.checked
        ? `${of(f.matched, f.checked)} ${f.checked === 1 ? "claim matches" : "claims match"} ${against}.`
        : f.factsExist
          ? `No claim could be matched to a fact on ${site} yet.`
          : `No facts from ${site} yet, so no claims were checked.`,
      detail: issues || undefined,
      tip: [
        f.confirmed
          ? `Verified: each claim was checked against facts ${company} confirmed.`
          : `Each claim was checked against facts on ${site}, not yet confirmed by ${company}.`,
        "A claim is accurate only when a fact matches it, and inaccurate only when a fact contradicts it.",
        f.couldntCheck
          ? `${plural(f.couldntCheck, "more claim", "more claims")} couldn't be checked: no fact on the website covers ${f.couldntCheck === 1 ? "it" : "them"}, so ${f.couldntCheck === 1 ? "it isn't" : "they aren't"} counted as right or wrong.`
          : "",
      ]
        .filter(Boolean)
        .join(" "),
      tone: f.wrong ? "inaccurate" : f.partly ? "partly_accurate" : f.checked ? "accurate" : "neutral",
    },
    {
      id: "left-out",
      question: "Does AI leave out anything important?",
      // In words, no percentage.
      value: l.total === 0 ? "No answers" : l.count === 0 ? "No" : "Yes",
      rate: null,
      answer:
        l.total === 0
          ? `No questions about ${company} were asked.`
          : l.count === 0
            ? `No answer about ${company} left out a relevant fact.`
            : `In ${of(l.count, l.total)} answers about ${company}, AI left out a relevant fact.`,
      tip: `Answers to questions about ${company} that missed at least one fact relevant to that question, out of all of them. A missing detail, not an error.`,
      tone: l.total === 0 ? "neutral" : l.count === 0 ? "accurate" : "coverage_gap",
    },
    {
      id: "sources",
      question: `Does AI use ${company}'s website as a source?`,
      value: of(s.count, s.total),
      rate: rate(s.count, s.total),
      answer: s.total === 0 ? "No answers to count yet." : `${of(s.count, s.total)} answers cited ${site}.`,
      tip: `Questions that don't name ${company}: ${of(s.discovery.count, s.discovery.total)}. Questions about ${company}: ${of(s.fact.count, s.fact.total)}. Any source listed: ${of(s.anySource, s.total)}. No sources listed means the evidence is unavailable, not that the answer is wrong.`,
      tone: s.total > 0 && s.count === s.total ? "accurate" : "neutral",
    },
  ];
}
