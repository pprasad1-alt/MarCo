/**
 * Manually collected sample reports (fixtures/samples/).
 *
 * Someone asks ChatGPT, Claude and Gemini the same 5 questions in their apps and
 * copies the answers into a JSON file (see fixtures/samples/README.md). MarCo
 * then applies its normal labelling rules to those answers, separately for each
 * assistant. Answers are never edited: every quote shown is taken word for word
 * from the file.
 *
 * Reading the answers (which sentences are claims about the company, and which
 * fact each relates to) is done ahead of time by `npm run sample:analyse`, one
 * batched Gemini call per assistant, and saved next to the sample. Without that
 * saved reading, the report still shows mentions and visibility gaps, and says
 * claims weren't checked yet. Nothing is guessed.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import { classifyAnswer } from "@/lib/classify";
import { mentionsBrand } from "@/lib/prompts";
import { buildSnapshotResults, type SnapshotResults } from "@/lib/results";
import {
  AnswerAnalysis,
  FactType,
  FocusArea,
  HttpUrl,
  QuestionType,
  type AuditRun,
  type Brand,
  type Claim,
  type Fact,
  type FindingKind,
  type Gap,
  type Prompt,
} from "@/lib/types";

export const ASSISTANTS = ["gemini", "chatgpt", "claude"] as const;
export type Assistant = (typeof ASSISTANTS)[number];
export const ASSISTANT_LABELS: Record<Assistant, string> = { gemini: "Gemini", chatgpt: "ChatGPT", claude: "Claude" };

const SampleSource = z
  .object({ title: z.string().trim().optional(), url: z.string().trim().optional() })
  .refine((s) => Boolean(s.title || s.url), "A source needs a title or a url.");

const SampleAnswer = z.object({
  questionId: z.string().min(1),
  /** Exactly as the assistant wrote it. Never edited. */
  answer: z.string().min(1),
  /** Sources the assistant listed, copied as shown. Empty = none shown. */
  sources: z.array(SampleSource).default([]),
  /** File name in public/samples/<slug>/, or null. */
  screenshot: z
    .string()
    .regex(/^[\w.-]+\.(png|jpe?g|webp)$/i, "Screenshot must be a plain file name like gemini-q1.png.")
    .nullable()
    .default(null),
});

const SampleAssistant = z.object({
  /** e.g. "Gemini app (web)". */
  appName: z.string().min(1),
  /** The model name as the app displayed it, e.g. "2.5 Flash". */
  modelShown: z.string().min(1),
  webSearchOn: z.boolean(),
  answers: z.array(SampleAnswer),
});

const Instructions = z.union([z.string(), z.array(z.string())]).optional();

export const ManualSample = z
  .object({
    _instructions: Instructions,
    /** Used in the address: /sample/<slug>. Lowercase letters, numbers and dashes. */
    slug: z.string().regex(/^[a-z0-9-]+$/),
    /** true only for TEMPLATE.json: fictional data, never used as "the" sample report. */
    isExample: z.boolean().default(false),
    company: z.object({
      _instructions: Instructions,
      name: z.string().min(1),
      url: HttpUrl,
      category: z.string().default(""),
      /** Competitors to count in "Who AI named". Optional. */
      competitors: z.array(z.string().min(1)).default([]),
    }),
    /** YYYY-MM-DD */
    collectedOn: z.iso.date(),
    collectedBy: z.string().min(1),
    questions: z
      .array(
        z.object({
          id: z.string().min(1),
          text: z.string().min(1),
          type: QuestionType,
          focusArea: FocusArea,
        }),
      )
      .min(1)
      .max(10),
    facts: z.array(
      z.object({
        id: z.string().min(1),
        factType: FactType,
        value: z.string().min(1),
        sourceUrl: HttpUrl,
        confirmedByCompany: z.boolean(),
      }),
    ),
    assistants: z.object({ gemini: SampleAssistant, chatgpt: SampleAssistant, claude: SampleAssistant }),
  })
  .superRefine((s, ctx) => {
    for (const q of s.questions) {
      if (q.type === "discovery" && mentionsBrand(q.text, s.company.name)) {
        ctx.addIssue({ code: "custom", path: ["questions"], message: `Discovery question ${q.id} names ${s.company.name}.` });
      }
    }
    const qids = s.questions.map((q) => q.id);
    for (const a of ASSISTANTS) {
      const got = s.assistants[a].answers.map((x) => x.questionId);
      for (const id of qids) {
        if (got.filter((g) => g === id).length !== 1) {
          ctx.addIssue({ code: "custom", path: ["assistants", a], message: `${ASSISTANT_LABELS[a]} needs exactly one answer for ${id}.` });
        }
      }
      for (const id of got) {
        if (!qids.includes(id)) ctx.addIssue({ code: "custom", path: ["assistants", a], message: `Unknown questionId ${id}.` });
      }
    }
  });
export type ManualSample = z.infer<typeof ManualSample>;

/** The saved reading of each answer (made by `npm run sample:analyse`). */
export const SampleAnalysis = z.object({
  slug: z.string(),
  analysedAt: z.string(),
  model: z.string(),
  assistants: z.partialRecord(
    z.enum(ASSISTANTS),
    z.record(z.string(), z.object({ answerHash: z.string(), analysis: AnswerAnalysis })),
  ),
});
export type SampleAnalysis = z.infer<typeof SampleAnalysis>;

/** Fingerprint of an answer's text, so a reading is only used for the exact text it was made from. */
export function answerHash(answer: string): string {
  return createHash("sha256").update(answer).digest("hex").slice(0, 16);
}

// ---------------------------------------------------------------------------
// Building the report
// ---------------------------------------------------------------------------

export type AssistantReport = {
  assistant: Assistant;
  label: string;
  appName: string;
  modelShown: string;
  webSearchOn: boolean;
  results: SnapshotResults;
  /** Answers whose claims were checked (a saved reading exists for that exact text). */
  checkedAnswers: number;
  totalAnswers: number;
  screenshots: Record<string, string | null>;
};

export type SideBySideRow = {
  question: ManualSample["questions"][number];
  cells: Record<Assistant, { mentioned: boolean; kinds: { kind: FindingKind; potential: boolean }[]; checked: boolean }>;
};

export type SampleReport = {
  sample: ManualSample;
  assistants: AssistantReport[];
  sideBySide: SideBySideRow[];
};

export function sampleRunId(assistant: Assistant, questionId: string) {
  return `${assistant}-${questionId}`;
}

export function buildSampleReport(sample: ManualSample, saved: SampleAnalysis | null): SampleReport {
  const brand: Brand = {
    id: `sample-${sample.slug}`,
    url: sample.company.url,
    name: sample.company.name,
    category: sample.company.category || "software",
    competitors: sample.company.competitors,
    ownerId: null,
    createdAt: `${sample.collectedOn}T00:00:00.000Z`,
  };
  const facts: Fact[] = sample.facts.map((f) => ({
    id: f.id,
    brandId: brand.id,
    factType: f.factType,
    value: f.value,
    sourceUrl: f.sourceUrl,
    confirmed: f.confirmedByCompany,
    version: 1,
    confirmedAt: f.confirmedByCompany ? brand.createdAt : null,
  }));
  // Findings stay "potential" except where they rely on a fact the company confirmed.
  const factsReviewed = facts.some((f) => f.confirmed);
  const prompts = new Map<string, Prompt>(
    sample.questions.map((q) => [q.id, { id: q.id, focusArea: q.focusArea, type: q.type, questionTemplate: q.text, version: 1 }]),
  );

  const reports = ASSISTANTS.map((assistant): AssistantReport => {
    const a = sample.assistants[assistant];
    const runs: AuditRun[] = [];
    const claims: Claim[] = [];
    const gaps: Gap[] = [];
    const screenshots: Record<string, string | null> = {};
    let checked = 0;
    for (const q of sample.questions) {
      const ans = a.answers.find((x) => x.questionId === q.id)!;
      const run: AuditRun = {
        id: sampleRunId(assistant, q.id),
        auditId: `sample-${sample.slug}-${assistant}`,
        promptId: q.id,
        promptVersion: 1,
        promptText: q.text,
        runNumber: 1,
        mode: "MANUAL",
        modelId: a.modelShown,
        groundingSettings: { manual: true, webSearchOn: a.webSearchOn },
        generationSettings: {},
        timestamp: brand.createdAt,
        answer: ans.answer,
        rawCitations: ans.sources.map((s) => ({ url: s.url ?? "", ...(s.title ? { title: s.title } : {}) })),
        status: "completed",
        error: null,
      };
      screenshots[run.id] = ans.screenshot ? `/samples/${sample.slug}/${ans.screenshot}` : null;
      const entry = saved?.assistants[assistant]?.[q.id];
      const usable = entry && entry.answerHash === answerHash(ans.answer) ? entry.analysis : null;
      if (usable) checked += 1;
      const result = classifyAnswer({
        run,
        prompt: { type: q.type, focusArea: q.focusArea },
        brandName: sample.company.name,
        facts,
        // Without a saved reading: no claims, and no coverage gaps (we can't tell what was covered).
        analysis: usable ?? { claims: [], relevantFactIds: [] },
        factsReviewed,
      });
      // Quotes are shown exactly as they appear in the file (same characters, same spacing).
      for (const c of result.claims) {
        const exact = exactSpan(c.answerExcerpt, ans.answer);
        if (exact) claims.push({ ...c, answerExcerpt: exact });
      }
      gaps.push(...result.gaps);
      runs.push(run);
    }
    return {
      assistant,
      label: ASSISTANT_LABELS[assistant],
      appName: a.appName,
      modelShown: a.modelShown,
      webSearchOn: a.webSearchOn,
      results: buildSnapshotResults({ runs, claims, gaps, facts, brand, extraction: [] }, (r) => prompts.get(r.promptId)!),
      checkedAnswers: checked,
      totalAnswers: sample.questions.length,
      screenshots,
    };
  });

  const sideBySide: SideBySideRow[] = sample.questions.map((question) => {
    const cells = Object.fromEntries(
      reports.map((r) => {
        const view = r.results.answers.find((v) => v.prompt.id === question.id)!;
        const answer = view.run.answer ?? "";
        return [
          r.assistant,
          {
            mentioned: mentionsBrand(answer, sample.company.name),
            kinds: view.findings.map((f) => ({ kind: f.kind, potential: f.potential })),
            checked: Boolean(saved?.assistants[r.assistant]?.[question.id]?.answerHash === answerHash(answer)),
          },
        ];
      }),
    ) as SideBySideRow["cells"];
    return { question, cells };
  });

  return { sample, assistants: reports, sideBySide };
}

/**
 * The exact passage of `answer` that `excerpt` quotes, ignoring differences in
 * spacing, letter case, citation markers like [1] and a closing full stop.
 * Null if the answer doesn't contain it.
 */
export function exactSpan(excerpt: string, answer: string): string | null {
  const words = excerpt
    .replace(/\s*\[\d+(?:\s*,\s*\d+)*\]/g, "")
    .replace(/[.!?]+\s*$/, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (words.length === 0) return null;
  const gap = "(?:\\s+|\\s*\\[\\d+(?:\\s*,\\s*\\d+)*\\]\\s*)+";
  const m = answer.match(new RegExp(words.join(gap) + "[.!?]?", "i"));
  return m ? m[0] : null;
}
