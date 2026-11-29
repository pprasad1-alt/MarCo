# Manually collected sample reports

A sample report shows how ChatGPT, Claude and Gemini answer the same 5 buyer
questions about one real company. You collect the answers by hand in each app;
MarCo labels them with its normal rules and shows them at `/sample/<slug>`.

`TEMPLATE.json` is a filled-in example with a fictional company (Tallyleaf).
Open `/sample/template` to see what the finished report looks like.

## Steps

1. **Copy the template.** Duplicate `TEMPLATE.json` and name it after the company,
   for example `acme.json`. In your copy:
   - set `"slug"` to a short lowercase name, e.g. `"acme"` (the report will be at `/sample/acme`);
   - set `"isExample"` to `false`;
   - delete the `_instructions` lines if you like (they are ignored).
2. **Company.** Fill in `name` (exactly as the company writes it), `url`
   (homepage), `category` (plain words, e.g. "carbon accounting software") and,
   optionally, `competitors` (names to count in "Who AI named").
3. **Questions.** Write the 5 questions you will ask, each with:
   - `id`: q1 to q5;
   - `type`: `"discovery"` for 3 questions that **never name the company**
     (e.g. "What are the best {category} tools for {buyer}?"), and
     `"fact_verification"` for 2 questions that do (e.g. "How much does Acme cost, and is there a free plan?");
   - `focusArea`: one of `product_features`, `pricing_plans`, `integrations`,
     `comparisons_alternatives`, `use_cases_customers`, `company_credibility`.
4. **Facts.** List the company's key facts from its own website, each with the
   page it came from (`sourceUrl`). `factType` is one of `product_feature`,
   `pricing`, `integration`, `competitor_positioning`, `use_case`, `customer`,
   `company`, `other`. Set `confirmedByCompany` to `true` only if someone at the
   company confirmed it. Findings stay "potential" otherwise.
5. **Collect the answers.** In each app (Gemini, ChatGPT, Claude), start a
   **new chat** for every question, paste the question exactly, and copy the answer.
   For each assistant fill in:
   - `appName`: e.g. "ChatGPT app (web)";
   - `modelShown`: the model name the app displays (e.g. in the model picker);
   - `webSearchOn`: `true` if web search was on (or the app searched on its own), else `false`.

   For each answer:
   - `answer`: the **exact text**, pasted unchanged. Don't fix typos or shorten it:
     MarCo quotes it word for word. In JSON, a line break is written `\n`
     and a double quote `\"` (or ask Claude Code to paste it in for you);
   - `sources`: the sources the app listed, copied as shown: `{"title": "…", "url": "…"}`
     (either may be left out). Use `[]` if it listed none;
   - `screenshot`: a file name such as `"chatgpt-q1.png"`, or `null`. Put the image in
     `public/samples/<slug>/`.
6. **Hand it over.** Send the file (and screenshots) to Claude Code, or commit it,
   then ask Claude Code to "register and analyse the sample". That:
   - adds two lines to `lib/sample-registry.ts`;
   - runs `npm run sample:analyse -- fixtures/samples/acme.json`, which reads the
     answers with Gemini (one call per assistant) and saves `acme.analysis.json`.

Once registered, the "Sample report" links in the header and on the landing page
open this report. The fictional FlowOps example stays at `/sample/flowops`.

## Rules MarCo follows

- Answer text is never edited. If you change an answer later, its old saved
  reading is ignored until you run the analyse command again.
- Each assistant gets its own scorecard. There is never a combined score.
- Without a saved reading (or a Gemini key), the report still shows mentions and
  visibility gaps, and says claims haven't been checked yet.
