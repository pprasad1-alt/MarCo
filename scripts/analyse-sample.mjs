#!/usr/bin/env node
/**
 * Reads the answers in a manually collected sample with Gemini (batched calls of
 * up to 3 answers per assistant) and saves the result next to it as <slug>.analysis.json.
 *
 *   npm run sample:analyse -- fixtures/samples/acme.json
 *
 * Needs GEMINI_API_KEY (uses GEMINI_HELPER_MODEL if set). The answers are never
 * changed; the saved reading is only used for the exact answer text it was made from.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const jiti = createJiti(import.meta.url, { alias: { "@": root } });
const { ManualSample, ASSISTANTS, ASSISTANT_LABELS, answerHash } = await jiti.import(path.join(root, "lib/samples.ts"));
const { liveAnalysisBatch } = await jiti.import(path.join(root, "lib/live.ts"));
const { geminiConfig } = await jiti.import(path.join(root, "lib/gemini.ts"));

const file = process.argv[2];
if (!file) {
  console.error("Usage: npm run sample:analyse -- fixtures/samples/<name>.json");
  process.exit(1);
}
const parsed = ManualSample.safeParse(JSON.parse(readFileSync(file, "utf8")));
if (!parsed.success) {
  console.error("The sample file has problems:");
  for (const i of parsed.error.issues) console.error(`- ${i.path.join(".")}: ${i.message}`);
  process.exit(1);
}
const sample = parsed.data;
const facts = sample.facts.map((f) => ({
  id: f.id,
  brandId: "sample",
  factType: f.factType,
  value: f.value,
  sourceUrl: f.sourceUrl,
  confirmed: f.confirmedByCompany,
  version: 1,
  confirmedAt: null,
}));

const out = { slug: sample.slug, analysedAt: new Date().toISOString(), model: geminiConfig().helperModel, assistants: {} };
for (const a of ASSISTANTS) {
  const items = sample.questions.map((q) => ({
    id: q.id,
    question: q.text,
    answer: sample.assistants[a].answers.find((x) => x.questionId === q.id).answer,
  }));
  process.stdout.write(`Reading ${ASSISTANT_LABELS[a]}'s ${items.length} answers... `);
  // Long answers: read in batches of up to 3, so one call doesn't run out of time.
  const result = {};
  for (let i = 0; i < items.length; i += 3) {
    Object.assign(result, await liveAnalysisBatch({ brandName: sample.company.name, facts, items: items.slice(i, i + 3) }));
  }
  out.assistants[a] = Object.fromEntries(
    items.map((i) => [i.id, { answerHash: answerHash(i.answer), analysis: result[i.id] }]),
  );
  const claims = Object.values(result).reduce((n, r) => n + r.claims.length, 0);
  console.log(`${claims} claims found.`);
}
const target = path.join(path.dirname(file), `${sample.slug}.analysis.json`);
writeFileSync(target, `${JSON.stringify(out, null, 2)}\n`);
console.log(`Saved ${path.relative(process.cwd(), target)}`);
