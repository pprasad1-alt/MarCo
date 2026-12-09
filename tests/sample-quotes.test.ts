/**
 * Every quote in the Tally sample appears word for word in what was stored: the tally.so page
 * passages, the saved AI answers (apps and scan) or the facts file. Fails the build otherwise.
 */
import { describe, expect, it } from "vitest";
import pages from "@/fixtures/samples/tally-pages.json";
import scan from "@/fixtures/samples/tally-scan-answers.json";
import tallyRaw from "@/fixtures/samples/tally.json";
import { loadSample } from "@/lib/sample-registry";
import { buildSampleActionCards } from "@/lib/sample-actions";

const answers = [...Object.values(tallyRaw.assistants).flatMap((a) => a.answers.map((x) => x.answer)), ...scan.answers.map((a) => a.answer)];
const passages = pages.pages.flatMap((p) => p.passages.map((text) => ({ url: p.url, text })));
const facts = tallyRaw.facts.map((f) => f.value);

function cards() {
  const found = loadSample("tally");
  if (!found?.ok) throw new Error("Tally sample missing");
  const built = buildSampleActionCards(found.report);
  if (!built) throw new Error("cards not built");
  return { built, report: found.report };
}

describe("Tally sample quotes are word for word", () => {
  it("content-check quotes come from the stored tally.so pages, and the note quotes them exactly", () => {
    const { built } = cards();
    for (const c of built) {
      for (const q of c.contentCheck.quotes) {
        expect(passages.some((p) => p.url === q.url && p.text.includes(q.text)), `${c.id}: ${q.text}`).toBe(true);
        expect(c.contentCheck.note, c.id).toContain(`“${q.text}”`);
      }
      // Any other “quoted” text in a content-check note must also be stored.
      for (const m of c.contentCheck.note.matchAll(/“([^”]+)”/g)) {
        expect(passages.some((p) => p.text.includes(m[1])) || facts.some((f) => f.includes(m[1])), `${c.id}: ${m[1]}`).toBe(true);
      }
    }
    expect(built[2].contentCheck.quotes[0]).toEqual({
      url: "https://tally.so/about",
      text: "we built Tally: a form builder that doesn’t break the bank and feels as simple as writing a document.",
    });
  });

  it("AI quotes on the cards come from the saved answers", () => {
    const { built } = cards();
    for (const c of built) {
      for (const p of c.points) if (p.ai.type === "quote") expect(answers.some((a) => a.includes((p.ai as { quote: string }).quote)), `${c.id} evidence`).toBe(true);
      if (c.supportingEvidence) expect(answers.some((a) => a.includes(c.supportingEvidence!.quote)), `${c.id} supporting`).toBe(true);
    }
  });

  it("every finding quote in the report comes from the saved answers, and every fact from the facts file", () => {
    const { built, report } = cards();
    for (const a of report.assistants)
      for (const v of a.results.answers)
        for (const f of v.findings) {
          if (f.quote && f.kind !== "visibility_gap") expect(v.run.answer ?? "", `${f.id}`).toContain(f.quote);
          if (f.fact) expect(facts, f.id).toContain(f.fact.value);
        }
    for (const c of built) for (const f of c.facts) expect(facts).toContain(f.value);
  });
});
