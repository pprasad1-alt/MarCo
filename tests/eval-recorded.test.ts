/** The labelled eval on saved readings: no Gemini call (CLAUDE.md hard rule). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LabeledSet, RecordedReadings, runRecordedEval } from "@/lib/eval";

const set = LabeledSet.parse(JSON.parse(readFileSync("evals/labeled.json", "utf8")));
const saved = RecordedReadings.parse(JSON.parse(readFileSync("evals/recorded/readings.json", "utf8")));

describe("eval on saved readings", () => {
  it("every saved reading belongs to a labelled example", () => {
    const ids = new Set(set.examples.map((e) => e.id));
    expect(Object.keys(saved.readings).every((id) => ids.has(id))).toBe(true);
  });

  it("0 false 'inaccurate', 0 omissions as errors, and the Kira paraphrases come out accurate", async () => {
    const { score } = await runRecordedEval(set, saved);
    expect(score.falseInaccurate).toEqual([]);
    expect(score.omissionsAsErrors).toEqual([]);
    expect(score.disagreements).toEqual([]);
    expect(score.examples).toBeGreaterThanOrEqual(3);
  });

  it("a paraphrase the reading didn't link stays unverifiable, never inaccurate", async () => {
    const r = saved.readings["kira-paraphrase-ownership"];
    const unlinked = {
      readings: {
        "kira-paraphrase-ownership": {
          ...r,
          analysis: { ...r.analysis, claims: r.analysis.claims.map((c) => (/assign owners/.test(c.excerpt) ? { ...c, factId: null, relation: "none" as const } : c)) },
        },
      },
    };
    const { outcomes, score } = await runRecordedEval(set, unlinked);
    expect(outcomes[0].claims.find((c) => /assign owners/.test(c.quote))?.got).toBe("unverifiable");
    expect(score.falseInaccurate).toEqual([]);
  });
});
