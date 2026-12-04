#!/usr/bin/env node
/**
 * npm run eval: runs MarCo's answer reading (Gemini, lighter model) and labelling rules
 * on the hand-labelled examples in evals/labeled.json, prints the comparison, and saves
 * the result in evals/results/ with the date and the question-library and
 * analysis-prompt versions. About 6 Gemini calls (one per 5 examples of one brand).
 *
 * Rule (CLAUDE.md): any new question library or analysis prompt version must be run
 * through this before it becomes the default. Claude Code never runs it against a live model
 * (it uses the owner's Gemini quota); it runs `npm run eval -- --recorded` instead, which
 * replays saved readings with no AI call. Real runs save their readings in the result file.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const jiti = createJiti(import.meta.url, { alias: { "@": root } });
const { LabeledSet, runEval, formatScore } = await jiti.import(path.join(root, "lib/eval.ts"));
const { liveAnalysisBatch, ANALYSIS_PROMPT_VERSION } = await jiti.import(path.join(root, "lib/live.ts"));
const { geminiConfig } = await jiti.import(path.join(root, "lib/gemini.ts"));
const { PROMPT_LIBRARY_V2 } = await jiti.import(path.join(root, "lib/prompts.ts"));

// --recorded: replay saved readings (evals/recorded/readings.json) through the labelling rules. No Gemini call.
if (process.argv.includes("--recorded")) {
  const { RecordedReadings, runRecordedEval } = await jiti.import(path.join(root, "lib/eval.ts"));
  const set = LabeledSet.parse(JSON.parse(readFileSync(path.join(root, "evals/labeled.json"), "utf8")));
  const saved = RecordedReadings.parse(JSON.parse(readFileSync(path.join(root, "evals/recorded/readings.json"), "utf8")));
  const { score, skipped } = await runRecordedEval(set, saved);
  const kinds = [...new Set(Object.values(saved.readings).map((r) => r.source))].join(" and ");
  console.log(`Replaying ${score.examples} saved readings (${kinds}); no Gemini calls. ${skipped.length} examples have no saved reading.\n`);
  console.log(formatScore(score));
  console.log("\nThis checks MarCo's labelling rules. Only a real eval run checks the reading prompt itself.");
  process.exit(score.falseInaccurate.length > 0 || score.omissionsAsErrors.length > 0 ? 2 : 0);
}

if (!process.env.GEMINI_API_KEY?.trim()) {
  console.error("npm run eval needs GEMINI_API_KEY (it runs MarCo's real answer reading). Nothing was run.");
  process.exit(1);
}
const set = LabeledSet.parse(JSON.parse(readFileSync(path.join(root, "evals/labeled.json"), "utf8")));
const model = geminiConfig().helperModel;
console.log(`Running ${set.examples.length} labelled examples with ${model} (analysis prompt v${ANALYSIS_PROMPT_VERSION})...\n`);
const readings = {};
const { outcomes, score } = await runEval(set, async (input) => {
  const out = await liveAnalysisBatch(input);
  Object.assign(readings, out);
  return out;
});
console.log(formatScore(score));

const ranAt = new Date().toISOString();
const libraryVersion = Math.max(...PROMPT_LIBRARY_V2.map((p) => p.version));
const dir = path.join(root, "evals/results");
mkdirSync(dir, { recursive: true });
const file = path.join(dir, `${ranAt.slice(0, 16).replace(":", "")}-library-v${libraryVersion}-analysis-v${ANALYSIS_PROMPT_VERSION}.json`);
writeFileSync(file, `${JSON.stringify({ ranAt, model, libraryVersion, analysisPromptVersion: ANALYSIS_PROMPT_VERSION, setVersion: set.version, score, outcomes, readings }, null, 2)}\n`);
console.log(`\nSaved ${path.relative(process.cwd(), file)}`);
process.exitCode = score.falseInaccurate.length > 0 || score.omissionsAsErrors.length > 0 ? 2 : 0;
