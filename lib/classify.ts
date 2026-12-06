/**
 * Classification rules (CLAUDE.md "Classification").
 *
 * Split of responsibilities:
 *  - The AI (or mock fixture) produces an AnswerAnalysis: which sentences are
 *    claims and which fact each one relates to. That is *evidence*, not a verdict.
 *  - This file applies the rules in code to decide labels, so the rules are
 *    deterministic and covered by tests.
 *
 * Rules:
 *  - Claims: accurate | inaccurate (contradicts a fact) | unverifiable (no matching fact).
 *  - Omissions are gaps, never claims, so an omission can never be "inaccurate".
 *    Visibility gap: a discovery answer doesn't include the brand.
 *    Coverage gap: a fact relevant to the question isn't mentioned.
 *  - Until facts are confirmed, every finding is "potential".
 *  - Citations play no part in the label: no citations = "citation evidence
 *    unavailable", never "inaccurate".
 *  - Coverage gap only when the answer doesn't address the fact at all: a fact a claim is
 *    about, or that the reading lists as covered, is never a gap.
 *  - Brand confusion: a passage describing a different product with the same name is a
 *    "potential brand confusion" finding, never a claim about the company and never "inaccurate".
 *  - Number double check (lib/numbers.ts): a "contradiction" whose numbers actually
 *    match the fact ("$49" vs "$49 per month") is never called inaccurate; it becomes
 *    unverifiable and is flagged "needs verification".
 */
import { FACT_TYPE_FOCUS } from "@/lib/findings";
import { compareNumbers, unknownNumbers } from "@/lib/numbers";
import { mentionsBrand } from "@/lib/prompts";
import { AnswerAnalysis, type AuditRun, type Claim, type Fact, type Gap, type Prompt } from "@/lib/types";

// Defined in lib/types.ts (it is stored on each audit run); re-exported here.
export { AnswerAnalysis };

export type ClassifyInput = {
  run: Pick<AuditRun, "id" | "answer">;
  /** focusArea, when known, limits coverage gaps to facts from the question's own focus area. */
  prompt: Pick<Prompt, "type"> & Partial<Pick<Prompt, "focusArea">>;
  brandName: string;
  facts: Fact[];
  analysis: AnswerAnalysis;
  /**
   * True once the customer has reviewed their facts (deep audits). Then only
   * findings that rely on a still-unconfirmed fact stay "potential".
   * Defaults to "every fact is confirmed".
   */
  factsReviewed?: boolean;
};

/** Findings are "potential" unless the facts they rely on are confirmed. */
export function factsAreConfirmed(facts: Fact[]): boolean {
  return facts.length > 0 && facts.every((f) => f.confirmed);
}

/**
 * The answer split into sentences, for counting claims: each line on its own (so a table row is
 * one sentence), then each line at ". ", "! " or "? ". Joined with single spaces, the pieces equal the
 * answer with its whitespace squashed (used to find which sentence a quote is in).
 */
export function splitSentences(answer: string): string[] {
  return answer
    .split(/\n+/)
    .flatMap((line) => {
      const pieces = line.split(/(?<=[.!?])\s+(?=\S)/).map((s) => s.replace(/\s+/g, " ").trim());
      // A list number ("1.") or a one- or two-word piece ("Yes!") belongs with the sentence after it.
      const out: string[] = [];
      let carry = "";
      for (const p of pieces) {
        if (!p) continue;
        const joined = carry ? `${carry} ${p}` : p;
        if (joined.split(" ").length <= 2 && p !== pieces.at(-1)) carry = joined;
        else {
          out.push(joined);
          carry = "";
        }
      }
      if (carry) out.push(carry);
      return out;
    })
    .filter(Boolean);
}

export function classifyAnswer({ run, prompt, brandName, facts: allFacts, analysis, factsReviewed }: ClassifyInput): {
  claims: Claim[];
  gaps: Gap[];
} {
  const answer = run.answer ?? "";
  // Facts the customer rejected are never used to judge a claim.
  const facts = allFacts.filter((f) => !f.rejected);
  const factById = new Map(facts.map((f) => [f.id, f]));
  const reviewed = factsReviewed ?? factsAreConfirmed(facts);

  // Passages about a different product with the same name are brand confusion, not claims about the company.
  // A namesake must actually share the company's name ("TallyPrime" for Tally), never a competitor.
  const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const brandKey = letters(brandName);
  // A line that only sets the other product aside or asks which one was meant isn't confusion.
  const SET_ASIDE = /\b(if you meant|if you mean|did you mean|assuming you mean|i'?m assuming|let me know|if you'?re (asking|looking) (about|for))\b/i;
  const namesakes = (analysis.namesakes ?? []).filter(
    (n) => brandKey.length > 0 && letters(n.name).includes(brandKey) && letters(n.name) !== brandKey && !SET_ASIDE.test(n.excerpt),
  );
  const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
  const aboutNamesake = (excerpt: string) =>
    namesakes.some((n) => norm(n.excerpt).includes(norm(excerpt)) || norm(excerpt).includes(norm(n.excerpt)));

  const factTexts = facts.map((f) => f.value);
  // Opinions (rankings, recommendations) aren't findings, unless the reading linked them to a fact.
  const checkable = analysis.claims.filter((c) => !aboutNamesake(c.excerpt) && !(c.opinion && c.relation === "none"));

  const unknownFigure = new Set<number>();
  const labelled: Claim[] = checkable.map((c, i) => {
    const fact = c.factId ? factById.get(c.factId) : undefined;
    let label: Claim["label"];
    let needsVerification = false;
    if (!fact || c.relation === "none") {
      label = "unverifiable"; // nothing to check it against
      if (unknownNumbers(c.excerpt, factTexts).length > 0) unknownFigure.add(i);
    } else if (c.relation === "supports") {
      // A specific figure that no fact states can't be confirmed, however it was read.
      label = unknownNumbers(c.excerpt, factTexts).length > 0 ? "unverifiable" : "accurate";
      if (label === "unverifiable") unknownFigure.add(i);
    } else if (compareNumbers(c.excerpt, fact.value) === "match") {
      // The reading said "contradicts", but the numbers agree: don't accuse; ask for a human check.
      label = "unverifiable";
      needsVerification = true;
    } else {
      label = "inaccurate"; // contradicts a fact: shown as "Potential inaccuracy" until confirmed
    }
    const matched = label === "unverifiable" && !needsVerification ? undefined : fact;
    return {
      id: `${run.id}-c${i + 1}`,
      auditRunId: run.id,
      answerExcerpt: c.excerpt,
      label,
      potential: !reviewed || (matched ? !matched.confirmed : false),
      matchedFactId: matched?.id ?? null,
      matchedFactVersion: matched?.version ?? null,
      verifiedSourceUrl: matched?.confirmed ? matched.sourceUrl : null,
      ...(needsVerification ? { needsVerification: true } : {}),
    };
  });

  // One claim per sentence (a table row counts as one sentence): the most important label wins.
  // A contradiction first; then a figure no fact backs (or numbers to verify); then a part that checks
  // out; an unchecked side remark ("so deals sync automatically") only when nothing in the sentence checks out.
  const rank = (c: Claim, i: number) =>
    c.label === "inaccurate" ? 0 : c.needsVerification || unknownFigure.has(i) ? 1 : c.label === "accurate" ? 2 : 3;
  const sentences = splitSentences(answer);
  const sentenceOf = (excerpt: string): number | null => {
    const at = norm(answer).indexOf(norm(excerpt));
    if (at === -1) return null;
    let pos = 0;
    for (let i = 0; i < sentences.length; i++) {
      pos += norm(sentences[i]).length + 1;
      if (at < pos) return i;
    }
    return sentences.length - 1;
  };
  const bySentence = new Map<string, { claim: Claim; rank: number; supportedBy: string | null }>();
  labelled.forEach((c, n) => {
    const i = sentenceOf(c.answerExcerpt);
    const key = i === null ? `x:${norm(c.answerExcerpt)}` : `s:${i}`;
    // The quote is the whole sentence, so a reader sees the claim in context.
    const whole = i === null ? c : { ...c, answerExcerpt: sentences[i] };
    const prev = bySentence.get(key);
    // A part of the sentence that matches a fact (kept to spot a partly accurate sentence).
    const supports = c.label === "accurate" && c.matchedFactId ? c.matchedFactId : null;
    const supportedBy = prev?.supportedBy ?? supports;
    if (!prev || rank(c, n) < prev.rank) bySentence.set(key, { claim: whole, rank: rank(c, n), supportedBy });
    else if (supports && !prev.supportedBy) prev.supportedBy = supports;
  });
  // Partly accurate: the sentence contradicts a fact AND another part of it matches a fact. Both must exist.
  const claims: Claim[] = [...bySentence.values()].map(({ claim, supportedBy }) =>
    claim.label === "inaccurate" && claim.matchedFactId && supportedBy
      ? { ...claim, label: "partly_accurate" as const, supportingFactId: supportedBy }
      : claim,
  );
  // Not claims: a bare list item of a few words ("- Custom thank-you pages"), a website name ("Website: tally.so")
  // or a plan-inheritance line ("Everything in Pro"). They are never counted, whether they match a fact or can't be
  // checked. One that contradicts a fact stays (a wrong plan or price is still worth showing).
  for (let i = claims.length - 1; i >= 0; i--) {
    const c = claims[i];
    if ((c.label === "accurate" || c.label === "unverifiable") && !c.needsVerification && isNonClaim(c.answerExcerpt)) claims.splice(i, 1);
  }
  const claimsAboutBrand = claims.length;

  // One finding per other product in an answer (its first passage); every passage about it is kept out of the claims.
  const firstByName = new Map<string, (typeof namesakes)[number]>();
  const at = (excerpt: string) => {
    const i = norm(answer).indexOf(norm(excerpt));
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  for (const n of namesakes) {
    const key = letters(n.name);
    const prev = firstByName.get(key);
    if (!prev || at(n.excerpt) < at(prev.excerpt)) firstByName.set(key, n);
  }
  // Own id series ("-n1", "-n2"): merged claims keep their reading's numbering, so "-c{length+1}" could repeat one.
  let namesakeNo = 0;
  for (const n of firstByName.values()) {
    namesakeNo += 1;
    claims.push({
      id: `${run.id}-n${namesakeNo}`,
      auditRunId: run.id,
      answerExcerpt: n.excerpt,
      label: "brand_confusion",
      potential: true,
      matchedFactId: null,
      matchedFactVersion: null,
      verifiedSourceUrl: null,
    });
  }

  const gaps: Gap[] = [];

  // Visibility gap: discovery answer that leaves the brand out.
  if (prompt.type === "discovery" && answer && !mentionsBrand(answer, brandName)) {
    gaps.push({
      id: `${run.id}-g${gaps.length + 1}`,
      auditRunId: run.id,
      type: "visibility",
      expected: brandName,
      expectedFactId: null,
      potential: !reviewed,
    });
  }

  // Coverage gap: a relevant fact the answer didn't address at all. Only for questions about the
  // company: a question that doesn't name it can't be expected to cover its details.
  // A fact counts as addressed if a claim is about it (whatever its label) or the reading says the answer covers it.
  const addressed = new Set<string>([
    ...claims.map((c) => c.matchedFactId).filter((id): id is string => Boolean(id)),
    ...analysis.claims.map((c) => c.factId).filter((id): id is string => Boolean(id)),
    ...(analysis.coveredFactIds ?? []),
  ]);
  // An answer that only describes a different product with the same name gets the brand-confusion finding alone.
  const confusionOnly = firstByName.size > 0 && claimsAboutBrand === 0;
  for (const factId of prompt.type === "discovery" || confusionOnly ? [] : analysis.relevantFactIds) {
    const fact = factById.get(factId);
    if (!fact || addressed.has(factId)) continue;
    // Only facts from the question's own focus area (a features question can't leave out a price).
    if (prompt.focusArea && FACT_TYPE_FOCUS[fact.factType] !== prompt.focusArea) continue;
    gaps.push({
      id: `${run.id}-g${gaps.length + 1}`,
      auditRunId: run.id,
      type: "coverage",
      expected: fact.value,
      expectedFactId: fact.id,
      potential: !reviewed || !fact.confirmed,
    });
  }

  return { claims, gaps };
}

/** A line that isn't a claim about the company: a short bare list item (no number or price), a website name or "Everything in Pro". */
export function isNonClaim(excerpt: string): boolean {
  const text = excerpt.trim();
  const listItem = /^([-*•]|\d+[.)])\s+/.test(text);
  const body = text
    .replace(/^([-*•]|\d+[.)])\s+/, "")
    .replace(/\*\*/g, "")
    .replace(/[.:;!]+$/, "")
    .trim();
  const words = body.split(/\s+/).filter(Boolean).length;
  // A short list item with a number or price ("- Pro: $25/month") is still a claim.
  if (listItem && words < 5 && !/[\d$€£¥]/.test(body)) return true;
  if (/^(official\s+)?(website|site|url|homepage|web\s?site)\s*:\s*\S+$/i.test(body)) return true;
  if (/^everything (in|from) (the )?[\p{L}\s]{1,30}( plan)?$/iu.test(body)) return true;
  return false;
}
