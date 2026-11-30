/**
 * The landing page's real example and proof numbers, worked out from the Tally sample
 * (fixtures/samples/tally.json and its saved reading), never typed in by hand.
 */
import { loadSample } from "@/lib/sample-registry";

export type LandingProof = {
  assistants: number;
  answers: number;
  /** Brand mix-ups ("Potential brand confusion" findings) across all assistants. */
  mixUps: number;
  /** Assistants that named the company in at least one answer to a question that didn't name it. */
  namedUnprompted: number;
};

export type LandingExample = {
  company: string;
  /** "30 Nov 2026" */
  collectedOn: string;
  /** The assistant whose answer mixed up the name. */
  assistant: string;
  question: string;
  /** The first sentence of that answer, word for word. */
  quote: string;
  /** The other assistants, which didn't describe a different product in that answer. */
  others: string[];
  /** The fact that the company is the product it is, if the sample has one. */
  fact: { value: string; host: string; url: string } | null;
};

function shortDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** The first sentence of an answer (up to the first full stop followed by a space or line end). */
export function firstSentence(text: string): string {
  const line = text.trim().split("\n")[0];
  const m = line.match(/^.*?[.!?](?=\s|$)/);
  return (m ? m[0] : line).trim();
}

export function landingData(slug = "tally"): { proof: LandingProof; example: LandingExample | null } | null {
  const found = loadSample(slug);
  if (!found?.ok) return null;
  const { sample, assistants } = found.report;
  const proof: LandingProof = {
    assistants: assistants.length,
    answers: assistants.reduce((n, a) => n + a.totalAnswers, 0),
    mixUps: assistants.reduce((n, a) => n + a.results.counts.brand_confusion, 0),
    namedUnprompted: assistants.filter((a) => (a.results.scorecard.find((m) => m.id === "unaided-mention")?.count ?? 0) > 0).length,
  };

  let example: LandingExample | null = null;
  for (const a of assistants) {
    const hit = a.results.answers.find((x) => x.findings.some((f) => f.kind === "brand_confusion"));
    if (!hit) continue;
    const others = assistants
      .filter((o) => o.assistant !== a.assistant)
      .filter((o) => !o.results.answers.some((x) => x.prompt.id === hit.prompt.id && x.findings.some((f) => f.kind === "brand_confusion")))
      .map((o) => o.label);
    const identity = sample.facts.find((f) => f.factType === "company" && /^\S+ is an? /i.test(f.value) && f.value.startsWith(sample.company.name));
    example = {
      company: sample.company.name,
      collectedOn: shortDate(sample.collectedOn),
      assistant: a.label,
      question: hit.run.promptText,
      quote: firstSentence(hit.run.answer ?? ""),
      others,
      fact: identity ? { value: identity.value, host: new URL(identity.sourceUrl).hostname.replace(/^www\./, ""), url: identity.sourceUrl } : null,
    };
    break;
  }
  return { proof, example };
}
