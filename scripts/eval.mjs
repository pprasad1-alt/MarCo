#!/usr/bin/env node
/**
 * npm run eval: runs MarCo's answer reading (Gemini, lighter model) and labelling rules
 * on the hand-labelled examples in evals/labeled.json, prints the comparison, and saves
 * the result in evals/results/ with the date and the question-library and
 * analysis-prompt versions. About 6 Gemini calls (one per 5 examples of one brand).
 *
 * Rule (CLAUDE.md): any new question library or analysis prompt version must be run
 * through this before it becomes the default.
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

if (!process.env.GEMINI_API_KEY?.trim()) {
  console.error("npm run eval needs GEMINI_API_KEY (it runs MarCo's real answer reading). Nothing was run.");
  process.exit(1);
}
const set = LabeledSet.parse(JSON.parse(readFileSync(path.join(root, "evals/labeled.json"), "utf8")));
const model = geminiConfig().helperModel;
console.log(`Running ${set.examples.length} labelled examples with ${model} (analysis prompt v${ANALYSIS_PROMPT_VERSION})...\n`);
const { outcomes, score } = await runEval(set, liveAnalysisBatch);
console.log(formatScore(score));

const ranAt = new Date().toISOString();
const libraryVersion = Math.max(...PROMPT_LIBRARY_V2.map((p) => p.version));
const dir = path.join(root, "evals/results");
mkdirSync(dir, { recursive: true });
const file = path.join(dir, `${ranAt.slice(0, 16).replace(":", "")}-library-v${libraryVersion}-analysis-v${ANALYSIS_PROMPT_VERSION}.json`);
writeFileSync(file, `${JSON.stringify({ ranAt, model, libraryVersion, analysisPromptVersion: ANALYSIS_PROMPT_VERSION, setVersion: set.version, score, outcomes }, null, 2)}\n`);
console.log(`\nSaved ${path.relative(process.cwd(), file)}`);
process.exitCode = score.falseInaccurate.length > 0 || score.omissionsAsErrors.length > 0 ? 2 : 0;
