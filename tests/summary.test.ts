import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runSnapshotToEnd, startSnapshot } from "@/lib/audit";
import { resolveMode } from "@/lib/mode";
import { buildSnapshotResults, type SnapshotResults } from "@/lib/results";
import { getSnapshotBundle } from "@/lib/store";
import { BANNED_SUMMARY_WORDS, buildSummary } from "@/lib/summary";

let dir: string;
let results: SnapshotResults;
beforeAll(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), "marco-summary-"));
  process.env.MARCO_DATA_DIR = dir;
  const s = await startSnapshot("https://flowops.com", resolveMode({}));
  if (!s.ok) throw new Error(s.error);
  await runSnapshotToEnd(s.auditId, resolveMode({}));
  results = buildSnapshotResults((await getSnapshotBundle(s.auditId))!);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("report summary box", () => {
  it("leads with the competitor headline, using counts", () => {
    const s = buildSummary(results, { assistant: "Gemini", confirmed: false });
    expect(s.sentences[0]).toBe("Gemini named ClickUp and Monday.com but not you in 2 of 3 answers to questions that don't name you.");
    expect(s.sentences.length).toBeLessThanOrEqual(3);
    expect(s.startHereId).toBe(results.topFindings[0].id);
  });

  it("says 'doesn't match your website' before facts are confirmed, and 'facts you confirmed' after, with no hedging", () => {
    expect(buildSummary(results, { assistant: "Gemini", confirmed: false }).sentences.join(" ")).toMatch(/1 claim about you doesn't match your website\./);
    expect(buildSummary(results, { assistant: "Gemini", confirmed: true }).sentences.join(" ")).toMatch(/1 claim about you doesn't match facts you confirmed\./);
  });

  it("every sentence uses counts and never claims cause, proof or improvement", () => {
    const variants: SnapshotResults[] = [
      results,
      { ...results, competitors: results.competitors.map((c) => (c.isBrand ? { ...c, count: c.total } : c)) },
      { ...results, competitors: results.competitors.map((c) => (c.isBrand ? c : { ...c, count: 0 })) },
      { ...results, answers: results.answers.map((a) => ({ ...a, findings: a.findings.filter((f) => f.kind !== "inaccurate") })) },
    ];
    for (const r of variants) {
      for (const confirmed of [true, false]) {
        const { sentences } = buildSummary(r, { assistant: "Gemini", confirmed });
        expect(sentences.length).toBeGreaterThan(0);
        for (const s of sentences) {
          expect(s, s).toMatch(/\d/);
          expect(s, s).not.toMatch(BANNED_SUMMARY_WORDS);
          expect(s, s).not.toMatch(/\d+%|increase|improv/i);
        }
      }
    }
    expect(buildSummary(variants[1], { assistant: "Gemini", confirmed: false }).sentences[0]).toBe("Gemini included you in 3 of 3 answers to questions that don't name you.");
    expect(buildSummary(variants[2], { assistant: "Gemini", confirmed: false }).sentences[0]).toBe("Gemini left you out of 2 of 3 answers to questions that don't name you.");
    expect(buildSummary(variants[3], { assistant: "Gemini", confirmed: true }).sentences[1]).toMatch(/^All \d+ checked claims about you matched facts you confirmed\.$/);
  });
});
