/**
 * Rule-based double check for numbers (prices, counts, years, percentages).
 *
 * When the AI reading says a claim CONTRADICTS a fact and both contain numbers of
 * the same kind, MarCo compares the numbers itself. If they actually agree
 * ("$49" vs "$49 per user per month", "$3,480 a year" vs "$290 a month"), the claim
 * is not called inaccurate: it becomes "unverifiable" and is flagged "needs
 * verification". Only numbers that really differ keep "inaccurate".
 */

export type NumKind = "money" | "percent" | "year" | "count";
export type Period = "month" | "year" | null;

export type Num = {
  kind: NumKind;
  value: number;
  /** money: "$", "€", "£" (USD/EUR/GBP words are mapped to these). */
  currency?: string | null;
  /** money: per month or per year, if stated. */
  period?: Period;
  /** money: explicitly per user / seat. */
  perUser?: boolean;
  /** count: what is counted, singular ("user", "seat", "integration"). */
  unit?: string;
};

const CURRENCY_WORDS: Record<string, string> = { usd: "$", dollars: "$", dollar: "$", eur: "€", euro: "€", euros: "€", gbp: "£", pounds: "£" };

function toNumber(raw: string, suffix?: string): number {
  let n = Number(raw.replace(/,/g, ""));
  if (suffix && /^k$/i.test(suffix)) n *= 1000;
  if (suffix && /^m$/i.test(suffix)) n *= 1_000_000;
  return n;
}

/** Reads the period and per-user wording just after a price. */
function priceContext(after: string): { period: Period; perUser: boolean } {
  const near = after.slice(0, 60).toLowerCase();
  const perUser = /^\s*(?:\/|per|a|each)\s*(?:user|seat|member)\b/.test(near) || /^[^.;]{0,25}\bper (?:user|seat|member)\b/.test(near);
  let period: Period = null;
  if (/^[^.;$€£]{0,35}(?:\/\s*mo(?:nth)?\b|per month\b|a month\b|each month\b|monthly\b|\/m\b|pm\b|p\/m\b)/.test(near)) period = "month";
  else if (/^[^.;$€£]{0,35}(?:\/\s*y(?:ea)?r\b|per (?:year|annum)\b|a year\b|each year\b|yearly\b|annually\b|per yr\b)/.test(near)) {
    // "per month, billed annually" was caught above; "billed annually" alone means a yearly amount.
    period = "year";
  }
  return { period, perUser };
}

export function extractNumbers(text: string): Num[] {
  const out: Num[] = [];
  const taken: [number, number][] = [];
  const free = (start: number, end: number) => !taken.some(([s, e]) => start < e && end > s);
  const take = (start: number, end: number) => taken.push([start, end]);

  // Money: "$49", "US$ 1,200", "€290", "49 USD", "$1.5k".
  for (const m of text.matchAll(/(US\$|\$|€|£)\s?(\d[\d,]*(?:\.\d+)?)\s?([km])?\b/gi)) {
    const { period, perUser } = priceContext(text.slice(m.index! + m[0].length));
    out.push({ kind: "money", value: toNumber(m[2], m[3]), currency: m[1].replace("US", ""), period, perUser });
    take(m.index!, m.index! + m[0].length);
  }
  for (const m of text.matchAll(/\b(\d[\d,]*(?:\.\d+)?)\s?(USD|EUR|GBP|dollars?|euros?|pounds)\b/gi)) {
    if (!free(m.index!, m.index! + m[0].length)) continue;
    const { period, perUser } = priceContext(text.slice(m.index! + m[0].length));
    out.push({ kind: "money", value: toNumber(m[1]), currency: CURRENCY_WORDS[m[2].toLowerCase()] ?? null, period, perUser });
    take(m.index!, m.index! + m[0].length);
  }
  // Percentages: "25%", "25 percent".
  for (const m of text.matchAll(/\b(\d+(?:\.\d+)?)\s?(%|percent\b)/gi)) {
    if (!free(m.index!, m.index! + m[0].length)) continue;
    out.push({ kind: "percent", value: Number(m[1]) });
    take(m.index!, m.index! + m[0].length);
  }
  // Years: 1990-2099 standing alone.
  for (const m of text.matchAll(/\b(19[89]\d|20\d\d)\b/g)) {
    if (!free(m.index!, m.index! + m[0].length)) continue;
    out.push({ kind: "year", value: Number(m[1]) });
    take(m.index!, m.index! + m[0].length);
  }
  // Counts: "5 users", "up to 10 seats", "1,200 startups", "50+ integrations".
  for (const m of text.matchAll(/\b(\d[\d,]*(?:\.\d+)?)\s?([km])?\+?\s+([a-z][a-z-]+)/gi)) {
    if (!free(m.index!, m.index! + m[1].length)) continue;
    const word = m[3].toLowerCase();
    if (["to", "and", "or", "of", "per", "a", "the", "in", "for"].includes(word)) continue;
    out.push({ kind: "count", value: toNumber(m[1], m[2]), unit: word.replace(/ies$/, "y").replace(/s$/, "") });
    take(m.index!, m.index! + m[0].length);
  }
  return out;
}

/** Same number (to the cent). */
const same = (a: number, b: number) => Math.abs(a - b) <= 0.01;
/** Within rounding, for converted amounts ($29.17 a month x 12 = $350 a year). */
const roughly = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.01, Math.abs(b) * 0.01);

function moneyAgrees(claim: Num, fact: Num): boolean {
  if (claim.currency && fact.currency && claim.currency !== fact.currency) return false;
  if (same(claim.value, fact.value)) {
    // Same amount: only a real disagreement if both state different periods ("$49 a month" vs "$49 a year").
    return !(claim.period && fact.period && claim.period !== fact.period);
  }
  // Annual vs monthly: $3,480 a year is $290 a month.
  if (claim.period === "year" && fact.period === "month") return roughly(claim.value, fact.value * 12);
  if (claim.period === "month" && fact.period === "year") return roughly(claim.value * 12, fact.value);
  return false;
}

function agrees(claim: Num, fact: Num): boolean {
  if (claim.kind !== fact.kind) return false;
  if (claim.kind === "money") return moneyAgrees(claim, fact);
  if (claim.kind === "count" && claim.unit && fact.unit && claim.unit !== fact.unit) return false;
  return same(claim.value, fact.value);
}

export type NumberCheck =
  /** Every number in the claim (of a kind the fact also states) matches the fact. */
  | "match"
  /** At least one number really differs from the fact. */
  | "differ"
  /** Nothing to compare (no numbers of the same kind in both). */
  | "not_numeric";

export function compareNumbers(claimText: string, factText: string): NumberCheck {
  const fact = extractNumbers(factText);
  if (fact.length === 0) return "not_numeric";
  const kinds = new Set(fact.map((f) => f.kind));
  const claim = extractNumbers(claimText).filter((c) => kinds.has(c.kind));
  if (claim.length === 0) return "not_numeric";
  return claim.every((c) => fact.some((f) => agrees(c, f))) ? "match" : "differ";
}

/**
 * Numbers in a claim that none of the facts state (same value, or the same price per month/year).
 * Used so a claim with a specific figure no fact backs ("~50,000+ submissions per month") is never
 * called accurate. List markers like "1." at the start don't count.
 */
export function unknownNumbers(claimText: string, factTexts: string[]): Num[] {
  const factNums = factTexts.flatMap((t) => extractNumbers(t));
  const plain = (t: string) => [...t.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, "")));
  const factValues = factTexts.flatMap(plain);
  return extractNumbers(claimText.replace(/^\s*(?:[-*•]\s*)?\d+[.)]\s+/, "")).filter(
    // Zero ("$0 / month") is just "free", not a figure to confirm.
    (n) => n.value !== 0 && !factValues.some((v) => same(v, n.value)) && !factNums.some((f) => f.kind === "money" && n.kind === "money" && moneyAgrees(n, f)),
  );
}
