# Labelled evaluation

`labeled.json` holds 26 hand-labelled examples: a question, the AI's answer, the company's
facts, and the labels a careful person would give (which claims are accurate, inaccurate or
unverifiable; whether there's a visibility gap or a coverage gap). Sources: the QA appendix
examples and negative tests, number traps ("$49" vs "$49 per month"), the sample template,
the FlowOps fixture and real answers from a snov.io run.

Run it (needs `GEMINI_API_KEY`; uses the lighter model, about 6 calls):

    npm run eval

It prints agreement per label, **false "inaccurate" labels** and **omissions treated as
errors** (both should be 0), lists every disagreement, and saves the result in `results/`
named with the time, the question-library version and the analysis-prompt version, so runs
can be compared. The command exits with an error if either trust number isn't 0.

Rule: any new question library or analysis prompt version must be run through `npm run eval`
before it becomes the default (see CLAUDE.md). Bump `ANALYSIS_PROMPT_VERSION` in
`lib/live.ts` whenever the analysis prompt changes.

To add an example, copy one in `labeled.json`. Every quote must appear word for word in the
answer, and discovery questions must not name the company (`tests/eval.test.ts` checks both).
Fix a label only when it was wrong, and say so in the example's `note`.
