#!/usr/bin/env node
/**
 * Builds a sample-report JSON file from a data document (see lib/sample-doc.ts):
 *
 *   node scripts/sample-from-doc.mjs fixtures/samples/tally-data.md fixtures/samples/tally.json
 *
 * Questions, facts and answers come from the document, word for word. Company and
 * collection details come from fixtures/samples/<slug>.meta.json, so nothing is guessed.
 * Screenshot names are kept only when the image is in public/samples/<slug>/; add the
 * images and run the script again to link them.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const jiti = createJiti(import.meta.url, { alias: { "@": root } });
const { docAnswers, docFacts, docQuestions, DOC_SECTIONS } = await jiti.import(path.join(root, "lib/sample-doc.ts"));
const { ManualSample } = await jiti.import(path.join(root, "lib/samples.ts"));

const [docFile, outFile] = process.argv.slice(2);
if (!docFile || !outFile) {
  console.error("Usage: node scripts/sample-from-doc.mjs <data.md> <out.json>");
  process.exit(1);
}
const md = readFileSync(docFile, "utf8");
const meta = JSON.parse(readFileSync(outFile.replace(/\.json$/, ".meta.json"), "utf8"));

const facts = docFacts(md).map((f) => ({ ...f, confirmedByCompany: false }));
const assistants = Object.fromEntries(
  Object.entries(DOC_SECTIONS).map(([key, heading]) => [
    key,
    {
      ...meta.assistants[key],
      // A screenshot is only linked once its image is in public/samples/<slug>/.
      answers: docAnswers(md, heading).map((a) => ({
        ...a,
        screenshot: a.screenshot && existsSync(path.join(root, "public/samples", meta.slug, a.screenshot)) ? a.screenshot : null,
      })),
    },
  ]),
);
const sample = {
  _instructions: `Built from ${path.basename(docFile)} by scripts/sample-from-doc.mjs. Edit the document, not this file, then run the script again.`,
  slug: meta.slug,
  isExample: false,
  company: meta.company,
  collectedOn: meta.collectedOn,
  collectedBy: meta.collectedBy,
  questions: docQuestions(md),
  facts,
  assistants: { gemini: assistants.gemini, chatgpt: assistants.chatgpt, claude: assistants.claude },
};
const checked = ManualSample.safeParse(sample);
if (!checked.success) {
  for (const i of checked.error.issues) console.error(`- ${i.path.join(".")}: ${i.message}`);
  process.exit(1);
}
writeFileSync(outFile, `${JSON.stringify(sample, null, 2)}\n`);
console.log(`Saved ${path.relative(process.cwd(), outFile)}: ${sample.questions.length} questions, ${facts.length} facts, ${Object.values(assistants).reduce((n, a) => n + a.answers.length, 0)} answers.`);
