/**
 * Audit runner: free snapshots and deep audits.
 *
 * Runs ONE small step per call and saves progress after each, so:
 *  - each server request stays short (Vercel time limits),
 *  - the progress screen can show "Question X of 5",
 *  - an error or reload resumes where it stopped instead of starting over.
 *
 * Snapshot:   reading -> facts -> asking (x5) -> classifying (1 batch of 5) -> done
 * Deep audit: asking (5 questions x 3 runs = 15) -> classifying (3 batches of 5) -> diagnosing -> done
 *
 * Questions (version 2) are filled from the company's website and saved on the
 * audit; re-audits reuse the exact saved text. Older audits without saved
 * questions keep using the version 1 library.
 *
 * Failed calls retry once, then surface a plain-language error. Results are
 * never invented to fill a gap.
 */
import { randomUUID } from "node:crypto";
import { AnswerAnalysis, classifyAnswer } from "@/lib/classify";
import { diagnose } from "@/lib/diagnose";
import { extractWebsite, NotConnectedError, ThinSiteError } from "@/lib/extract";
import { GEMINI_ERROR_MESSAGES, GeminiError } from "@/lib/gemini";
import { track } from "@/lib/events";
import { errorKind, log } from "@/lib/log";
import { MIN_CALL_MS, runWithStepContext, STEP_BUDGET_MS, stepUsage, timeLeft, WaitAndRetry } from "@/lib/step-context";
import { TavilyError } from "@/lib/tavily";
import { extractFacts, toUnconfirmedFacts } from "@/lib/facts";
import { getMode, modeInfoFor, type ModeInfo } from "@/lib/mode";
import { liveAnalysisBatch, liveAnswer, type LiveAnswer } from "@/lib/live";
import { crawlSite } from "@/lib/crawl-fetch";
import { mockCrawlReport } from "@/lib/crawl";
import { clarityQuestions, clarityRisk, mockClarityAnswer, readClarityAnswer } from "@/lib/clarity";
import { MOCK_DEEP_AREAS, MOCK_ERROR_HOST, MOCK_FIXTURE, mockAnswerFor, mockDelay } from "@/lib/mock";
import {
  buildQuestions,
  checkEditedQuestion,
  DEEP_PROMPT_IDS_V2,
  DEEP_RUNS_PER_QUESTION,
  fillPrompt,
  getDeepPrompts,
  getPrompt,
  getSnapshotPrompts,
  SNAPSHOT_PROMPT_IDS_V2,
  type QuestionContext,
} from "@/lib/prompts";
import { readStore, updateStore, type StoreData } from "@/lib/store";
import { validateUrl } from "@/lib/url";
import { FACT_TYPE_FOCUS } from "@/lib/findings";
import {
  FOCUS_AREA_LABELS,
  type Audit,
  type AuditQuestion,
  type AuditRun,
  type Brand,
  type Fact,
  type FocusArea,
  type Prompt,
  type SnapshotProgress,
} from "@/lib/types";

export type SnapshotStatus = Pick<SnapshotProgress, "auditId" | "step" | "index" | "totalQuestions" | "status" | "error" | "errorCode"> & {
  /** When status is "waiting": seconds until the browser should call the step again. */
  waitSeconds?: number;
  waitReason?: "rate_limit" | "time_budget";
};

export class SnapshotNotFoundError extends Error {}

function now(): string {
  return new Date().toISOString();
}

function toStatus(p: SnapshotProgress): SnapshotStatus {
  const { auditId, step, index, totalQuestions, status, error, errorCode } = p;
  const base = { auditId, step, index, totalQuestions, status, error, errorCode: errorCode ?? null };
  if (status !== "waiting") return base;
  const ms = p.retryAt ? new Date(p.retryAt).getTime() - Date.now() : 0;
  return { ...base, waitSeconds: Math.max(1, Math.ceil(ms / 1000)), waitReason: p.waitReason ?? "rate_limit" };
}

/** Rate-limit waits in a row before MarCo stops and shows an error instead. */
export const MAX_WAITS_IN_A_ROW = 6;

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

/** Validates the URL and creates the brand, audit and progress records. */
export async function startSnapshot(
  inputUrl: string,
  mode: ModeInfo = getMode(),
  owner: { ownerId?: string | null; ownerTokenHash?: string | null; visibility?: "private" | "public" } = {},
): Promise<{ ok: true; auditId: string; brandId: string } | { ok: false; error: string }> {
  const checked = validateUrl(inputUrl);
  if (!checked.ok) return checked;

  const brandId = randomUUID();
  const auditId = randomUUID();
  const createdAt = now();
  const live = mode.mode !== "MOCK";
  // MOCK: the profile comes from the FlowOps fixture, whatever URL was entered.
  // Live: the audit is of the company's site (its homepage, even if a deeper page was entered);
  // name, category and competitors are filled in from its pages at the "Extracting facts" step.
  const host = new URL(checked.url).hostname.replace(/^www\./, "");
  const brand: Brand = {
    id: brandId,
    url: live ? new URL(checked.url).origin + "/" : checked.url,
    name: live ? host.split(".")[0].replace(/^./, (c) => c.toUpperCase()) : MOCK_FIXTURE.brand.name,
    category: live ? "software" : MOCK_FIXTURE.brand.category,
    competitors: live ? [] : MOCK_FIXTURE.brand.competitors,
    ...(live ? {} : { buyer: MOCK_FIXTURE.brand.buyer, useCases: MOCK_FIXTURE.brand.useCases }),
    ownerId: owner.ownerId ?? null,
    ownerTokenHash: owner.ownerId ? null : (owner.ownerTokenHash ?? null),
    visibility: owner.visibility ?? "private",
    createdAt,
  };

  await updateStore({ newBrandId: brandId }, (data) => {
    data.brands.push(brand);
    data.audits.push({ id: auditId, brandId, type: "snapshot", focusArea: null, baselineAuditId: null, createdAt, mode: mode.mode });
    data.progress.push({
      auditId,
      step: "reading",
      index: 0,
      totalQuestions: SNAPSHOT_PROMPT_IDS_V2.length,
      status: "running",
      error: null,
      attempts: 0,
      updatedAt: createdAt,
    });
  });
  return { ok: true, auditId, brandId };
}

/** Follow-up audits use the mode of the audit they build on, so a mock sample stays mock. */
export async function inheritedMode(auditId: string, fallback: ModeInfo): Promise<ModeInfo> {
  const stored = (await readStore({ auditId })).audits.find((a) => a.id === auditId)?.mode;
  return stored ? modeInfoFor(stored) : fallback;
}

/** What the version 2 slots are filled from: the brand profile, plus (deep audits) its confirmed facts' topics. */
export function questionContext(brand: Brand, facts: Fact[] = [], focusArea?: FocusArea): QuestionContext {
  const confirmed = facts.filter((f) => f.confirmed && !f.rejected && f.topic && (!focusArea || FACT_TYPE_FOCUS[f.factType] === focusArea));
  const topicsOf = (type: Fact["factType"]) => [...new Set(confirmed.filter((f) => f.factType === type).map((f) => f.topic!.trim()))];
  return {
    name: brand.name,
    category: brand.category,
    buyer: brand.buyer,
    useCases: brand.useCases,
    competitors: brand.competitors,
    topics: { feature: topicsOf("product_feature"), integration: topicsOf("integration"), plan: topicsOf("pricing") },
  };
}

/** The 5 deep audit questions for a focus area, filled from the profile and CONFIRMED facts. */
export function deepQuestionsFor(brand: Brand, facts: Fact[], focusArea: FocusArea): AuditQuestion[] {
  return buildQuestions(DEEP_PROMPT_IDS_V2[focusArea], questionContext(brand, facts, focusArea));
}

/**
 * Applies the customer's edits to the planned questions. Only the wording can
 * change (same question slots, same order); discovery questions must never
 * name the brand.
 */
export function applyQuestionEdits(
  planned: AuditQuestion[],
  edits: { promptId: string; text: string }[] | undefined,
  brandName: string,
): { ok: true; questions: AuditQuestion[] } | { ok: false; error: string } {
  if (!edits) return { ok: true, questions: planned };
  if (edits.length !== planned.length || edits.some((e, i) => e.promptId !== planned[i].promptId)) {
    return { ok: false, error: "The questions changed since this page loaded. Reload the page and try again." };
  }
  const questions = planned.map((q, i) => {
    const text = edits[i].text.trim().replace(/\s+/g, " ");
    return text === q.text ? q : { ...q, text };
  });
  for (const [i, q] of questions.entries()) {
    const problem = checkEditedQuestion(q, brandName);
    if (problem) return { ok: false, error: `Question ${i + 1}: ${problem}` };
  }
  return { ok: true, questions };
}

/** Starts a deep audit: 5 questions in one focus area, 3 fresh runs each. Needs reviewed facts. */
export async function startDeepAudit(
  snapshotId: string,
  focusArea: FocusArea,
  requestedMode: ModeInfo = getMode(),
  edits?: { promptId: string; text: string }[],
): Promise<{ ok: true; auditId: string } | { ok: false; error: string }> {
  const mode = await inheritedMode(snapshotId, requestedMode);
  if (mode.mode === "MOCK" && !MOCK_DEEP_AREAS.includes(focusArea)) {
    return {
      ok: false,
      error: `Sample data for “${FOCUS_AREA_LABELS[focusArea]}” isn't available in mock mode. Choose another focus area.`,
    };
  }
  const auditId = randomUUID();
  const createdAt = now();
  const result = await updateStore({ auditId: snapshotId }, (data) => {
    const snapshot = data.audits.find((a) => a.id === snapshotId);
    const brand = snapshot && data.brands.find((b) => b.id === snapshot.brandId);
    if (!snapshot || !brand) return { ok: false as const, error: "We couldn't find that snapshot. Please start a new one." };
    if (!brand.factsReviewedAt) return { ok: false as const, error: "Confirm your facts before running a deep audit." };
    let planned: AuditQuestion[];
    try {
      planned = deepQuestionsFor(brand, data.facts.filter((f) => f.brandId === brand.id), focusArea);
    } catch (err) {
      return { ok: false as const, error: (err as Error).message };
    }
    const edited = applyQuestionEdits(planned, edits, brand.name);
    if (!edited.ok) return edited;
    const total = edited.questions.length * DEEP_RUNS_PER_QUESTION;
    data.audits.push({
      id: auditId,
      brandId: brand.id,
      type: "deep",
      focusArea,
      baselineAuditId: null,
      createdAt,
      mode: mode.mode,
      questions: edited.questions,
    });
    data.progress.push({ auditId, step: "asking", index: 0, totalQuestions: total, status: "running", error: null, attempts: 0, updatedAt: createdAt });
    return { ok: true as const, auditId };
  });
  return result;
}

/**
 * Starts a re-audit: the same 5 questions as the baseline deep audit, 3 fresh runs each.
 * The baseline is always the original deep audit, so every re-audit compares to the same starting point.
 */
export async function startReAudit(
  auditId: string,
  requestedMode: ModeInfo = getMode(),
): Promise<{ ok: true; auditId: string } | { ok: false; error: string }> {
  const mode = await inheritedMode(auditId, requestedMode);
  const newId = randomUUID();
  const createdAt = now();
  return updateStore({ auditId }, (data) => {
    const source = data.audits.find((a) => a.id === auditId);
    const baseline = source?.type === "re_audit" ? data.audits.find((a) => a.id === source.baselineAuditId) : source;
    if (!baseline || baseline.type !== "deep" || !baseline.focusArea) {
      return { ok: false as const, error: "Only a finished deep audit can be re-audited." };
    }
    const done = data.progress.find((p) => p.auditId === baseline.id)?.status === "done";
    if (!done) return { ok: false as const, error: "Wait for the deep audit to finish before re-auditing." };
    // Exactly the same questions as the baseline, word for word.
    const total = auditPlan(baseline).length;
    data.audits.push({
      id: newId,
      brandId: baseline.brandId,
      type: "re_audit",
      focusArea: baseline.focusArea,
      baselineAuditId: baseline.id,
      createdAt,
      mode: mode.mode,
      ...(baseline.questions ? { questions: baseline.questions.map((q) => ({ ...q })) } : {}),
    });
    data.progress.push({ auditId: newId, step: "asking", index: 0, totalQuestions: total, status: "running", error: null, attempts: 0, updatedAt: createdAt });
    return { ok: true as const, auditId: newId };
  });
}

/**
 * Which question to ask, and which run of it, for each answer slot in an audit.
 * `text` is the saved question (version 2); older audits fill version 1 templates.
 */
export function auditPlan(
  audit: Pick<Audit, "type" | "focusArea" | "questions">,
): { prompt: Prompt; runNumber: number; text?: string }[] {
  const runs = audit.type === "snapshot" ? 1 : DEEP_RUNS_PER_QUESTION;
  if (audit.questions?.length) {
    return audit.questions.flatMap((q) =>
      Array.from({ length: runs }, (_, i) => ({ prompt: getPrompt(q.promptId), runNumber: i + 1, text: q.text })),
    );
  }
  if (audit.type === "snapshot" || !audit.focusArea) return getSnapshotPrompts().map((prompt) => ({ prompt, runNumber: 1 }));
  return getDeepPrompts(audit.focusArea).flatMap((prompt) =>
    Array.from({ length: DEEP_RUNS_PER_QUESTION }, (_, i) => ({ prompt, runNumber: i + 1 })),
  );
}

/** At most this many answers are read per analysis call. */
export const ANALYSIS_BATCH_SIZE = 5;
/**
 * At most this many characters of answer text per analysis call. Short answers (a typical
 * snapshot is 5 x 1,500-2,500 characters) are read in one call; long ones are split, so one
 * call doesn't run out of time. 5 long Tally answers (26,000 characters) become 2 calls.
 */
export const ANALYSIS_BATCH_CHARS = 15_000;

/**
 * Where the analysis batch that starts at `start` ends (exclusive): up to 5 answers and
 * 15,000 characters, and always at least one answer. Each batch is its own step, saved when it
 * succeeds, so "Try again" only reads the batch that failed.
 */
export function analysisBatchEnd(runs: Pick<AuditRun, "answer">[], start: number): number {
  let end = start;
  let chars = 0;
  while (end < runs.length && end - start < ANALYSIS_BATCH_SIZE) {
    const len = runs[end].answer?.length ?? 0;
    if (end > start && chars + len > ANALYSIS_BATCH_CHARS) break;
    chars += len;
    end += 1;
  }
  return end;
}

// ---------------------------------------------------------------------------
// Asking the AI (mock now; Gemini later, same return type)
// ---------------------------------------------------------------------------

async function askAI(
  prompt: Prompt,
  promptText: string,
  ctx: { mode: ModeInfo; brandUrl: string; userRetries: number; index: number; runNumber: number; isSnapshot: boolean; isReaudit: boolean },
): Promise<LiveAnswer> {
  if (ctx.mode.mode !== "MOCK") return liveAnswer(promptText, ctx.mode);
  await mockDelay();
  // Demo of the error state: fails on question 4 until the user presses "Try again".
  if (ctx.isSnapshot && new URL(ctx.brandUrl).hostname === MOCK_ERROR_HOST && ctx.index === 3 && ctx.userRetries === 0) {
    throw new Error("The AI service didn't respond (mock error for testing).");
  }
  const fixture = mockAnswerFor(prompt.id, ctx.runNumber, ctx.isReaudit);
  if (!fixture) throw new Error(`No mock answer for question ${prompt.id}.`);
  return {
    answer: fixture.answer,
    citations: fixture.citations,
    modelId: ctx.isReaudit ? MOCK_FIXTURE.reauditModelId : "mock-fixture",
    groundingSettings: {},
    generationSettings: {},
    groundingMetadata: null,
    usageMetadata: null,
  };
}

/** The mock fixture's analysis for one run, with fixture fact keys mapped to this brand's fact ids. */
function mockAnalysis(promptId: string, runNumber: number, brandId: string, isReaudit: boolean): AnswerAnalysis | null {
  const fixture = mockAnswerFor(promptId, runNumber, isReaudit);
  if (!fixture) return null;
  const id = (key: string) => `${brandId}-${key}`;
  return AnswerAnalysis.parse({
    claims: fixture.analysis.claims.map((c) => ({ ...c, factId: c.factId ? id(c.factId) : null })),
    relevantFactIds: fixture.analysis.relevantFactIds.map(id),
  });
}

/** Reads a batch of answers: one Gemini call for the whole batch (live), or the fixture (mock). */
async function analyzeBatch(
  runs: AuditRun[],
  mode: ModeInfo,
  brandId: string,
  isReaudit: boolean,
  live: { brandName: string; facts: Fact[] },
): Promise<Record<string, AnswerAnalysis>> {
  if (mode.mode !== "MOCK") {
    return liveAnalysisBatch({
      brandName: live.brandName,
      facts: live.facts,
      items: runs.map((r) => ({ id: r.id, question: r.promptText, answer: r.answer ?? "" })),
    });
  }
  const out: Record<string, AnswerAnalysis> = {};
  for (const run of runs) {
    const analysis = mockAnalysis(run.promptId, run.runNumber, brandId, isReaudit);
    if (!analysis) throw new Error(`No mock analysis for question ${run.promptId}.`);
    out[run.id] = analysis;
  }
  return out;
}

/**
 * After the customer reviews their facts, re-apply the labelling rules to the
 * brand's snapshot answers: a confirmed contradiction becomes "Inaccurate"
 * (no longer "potential"), and a claim about a rejected fact becomes
 * "Unverifiable". Uses the analysis saved with each answer; no new AI calls.
 * Deep audits are not relabelled (that would regenerate their drafts); they
 * get a "fact changed" flag instead.
 */
export function reclassifySnapshots(data: StoreData, brandId: string): number {
  const brand = data.brands.find((b) => b.id === brandId);
  if (!brand) return 0;
  const facts = data.facts.filter((f) => f.brandId === brandId);
  const snapshotIds = new Set(data.audits.filter((a) => a.brandId === brandId && a.type === "snapshot").map((a) => a.id));
  let updated = 0;
  for (const run of data.auditRuns.filter((r) => snapshotIds.has(r.auditId) && r.status === "completed")) {
    const analysis = run.analysis ?? (run.mode === "MOCK" ? mockAnalysis(run.promptId, run.runNumber, brandId, false) : null);
    if (!analysis) continue;
    const { claims, gaps } = classifyAnswer({
      run,
      prompt: getPrompt(run.promptId),
      brandName: brand.name,
      facts,
      analysis,
      factsReviewed: Boolean(brand.factsReviewedAt),
    });
    data.claims = data.claims.filter((c) => c.auditRunId !== run.id).concat(claims);
    data.gaps = data.gaps.filter((g) => g.auditRunId !== run.id).concat(gaps);
    run.analysis = analysis;
    updated += 1;
  }
  return updated;
}

// ---------------------------------------------------------------------------
// Advance one step
// ---------------------------------------------------------------------------

function load(data: StoreData, auditId: string) {
  const progress = data.progress.find((p) => p.auditId === auditId);
  const audit = data.audits.find((a) => a.id === auditId);
  const brand = audit && data.brands.find((b) => b.id === audit.brandId);
  if (!progress || !audit || !brand) throw new SnapshotNotFoundError("Audit not found.");
  return { progress, audit, brand };
}

async function runStep(auditId: string, requestedMode: ModeInfo): Promise<SnapshotStatus> {
  // Read current state (no work inside the store lock: AI calls can be slow).
  const snapshot = await updateStore({ auditId }, (data) => {
    const { progress, brand, audit } = load(data, auditId);
    return {
      progress: { ...progress },
      brand: { ...brand },
      audit: { ...audit },
      pages: data.extractionCache[brand.url]?.pages,
      runs: data.auditRuns.filter((r) => r.auditId === auditId),
      facts: data.facts.filter((f) => f.brandId === brand.id),
    };
  });
  const { progress, brand, audit } = snapshot;
  // An audit keeps the mode it started in (e.g. the mock sample report stays mock when keys are added).
  const mode = audit.mode ? modeInfoFor(audit.mode) : requestedMode;
  if (progress.status === "done") return toStatus(progress);
  // Called before a rate-limit wait is over (e.g. a reload): just say how long is left.
  if (progress.status === "waiting" && progress.retryAt && new Date(progress.retryAt).getTime() - Date.now() > 1000) {
    return toStatus(progress);
  }

  const plan = auditPlan(audit);
  const isSnapshot = audit.type === "snapshot";

  // Do the work for the current step, retrying once on failure.
  type Apply = (data: StoreData, p: SnapshotProgress) => void;
  const work = async (): Promise<Apply> => {
    switch (progress.step) {
      case "reading": {
        // Website extraction is cached by URL; audit answers never are.
        const pages = snapshot.pages ?? (await extractWebsite(brand.url, mode));
        return (data, p) => {
          data.extractionCache[brand.url] = { pages, cachedAt: now() };
          p.step = isSnapshot ? "crawl" : "facts";
        };
      }
      case "crawl": {
        // "Can AI tools read your site?": plain requests to the company's own site, no AI.
        // Never fails the snapshot: a check that can't run is shown as "Couldn't be checked".
        const pages = snapshot.pages ?? [];
        const homepage = new URL(brand.url);
        const report =
          mode.mode === "MOCK"
            ? mockCrawlReport(brand.url, pages.map((pg) => new URL(pg.url).pathname).filter((path) => path !== "/" && path !== homepage.pathname).slice(0, 3))
            : await crawlSite({
                homepage: brand.url,
                keyPages: pages.map((pg) => pg.url),
                rendered: Object.fromEntries(pages.map((pg) => [pg.url, pg.content])),
              }).catch(() => null);
        return (data, p) => {
          const a = data.audits.find((x) => x.id === auditId);
          if (a && report) a.crawl = report;
          p.step = "facts";
        };
      }
      case "facts": {
        const pages = snapshot.pages ?? (await extractWebsite(brand.url, mode));
        const extracted = await extractFacts(pages, mode);
        const facts = toUnconfirmedFacts(brand.id, extracted.facts);
        return (data, p) => {
          data.facts = data.facts.filter((f) => f.brandId !== brand.id).concat(facts);
          // Live: the company's name, category and competitors come from its own pages (editable later).
          const b = data.brands.find((x) => x.id === brand.id);
          if (b && extracted.profile) {
            b.name = extracted.profile.name;
            b.category = extracted.profile.category;
            b.competitors = extracted.profile.competitors.slice(0, 3);
            b.buyer = extracted.profile.buyer || undefined;
            b.useCases = extracted.profile.useCases.slice(0, 3);
          }
          // The snapshot's 5 questions, filled from the profile and saved with the audit.
          const a = data.audits.find((x) => x.id === auditId);
          if (a && b && !a.questions) a.questions = buildQuestions(SNAPSHOT_PROMPT_IDS_V2, questionContext(b));
          p.step = "asking";
          p.index = 0;
        };
      }
      case "asking": {
        const { prompt, runNumber, text } = plan[progress.index];
        const promptText = text ?? fillPrompt(prompt, brand);
        // Every run is a fresh call: audit answers are never cached.
        const result = await askAI(prompt, promptText, {
          mode,
          brandUrl: brand.url,
          userRetries: progress.attempts,
          index: progress.index,
          runNumber,
          isSnapshot,
          isReaudit: audit.type === "re_audit",
        });
        const run: AuditRun = {
          id: `${auditId}-r${progress.index + 1}`,
          auditId,
          promptId: prompt.id,
          promptVersion: prompt.version,
          promptText,
          runNumber,
          mode: mode.mode,
          modelId: result.modelId,
          groundingSettings: result.groundingSettings,
          generationSettings: result.generationSettings,
          groundingMetadata: result.groundingMetadata,
          usageMetadata: result.usageMetadata,
          timestamp: now(),
          answer: result.answer,
          rawCitations: result.citations,
          status: "completed",
          error: null,
        };
        return (data, p) => {
          data.auditRuns = data.auditRuns.filter((r) => r.id !== run.id).concat(run);
          p.index += 1;
          if (p.index >= p.totalQuestions) {
            p.step = "classifying";
            p.index = 0;
          }
        };
      }
      case "classifying": {
        // Read up to 5 answers (15,000 characters) in one call, then apply the labelling rules to each.
        const batch = snapshot.runs.slice(progress.index, analysisBatchEnd(snapshot.runs, progress.index));
        if (batch.length === 0) throw new Error("An AI answer is missing, so it can't be classified.");
        const analyses = await analyzeBatch(batch, mode, brand.id, audit.type === "re_audit", {
          brandName: brand.name,
          facts: snapshot.facts,
        });
        const labelled = batch.map((run) => {
          const analysis = analyses[run.id];
          const { claims, gaps } = classifyAnswer({
            run,
            prompt: getPrompt(run.promptId),
            brandName: brand.name,
            facts: snapshot.facts,
            analysis,
            // Snapshots run before fact review, so their findings stay "potential".
            factsReviewed: isSnapshot ? false : Boolean(brand.factsReviewedAt),
          });
          return { run, analysis, claims, gaps };
        });
        return (data, p) => {
          for (const { run, analysis, claims, gaps } of labelled) {
            data.claims = data.claims.filter((c) => c.auditRunId !== run.id).concat(claims);
            data.gaps = data.gaps.filter((g) => g.auditRunId !== run.id).concat(gaps);
            // Keep the analysis so labels can be re-applied if the customer's facts change.
            const stored = data.auditRuns.find((r) => r.id === run.id);
            if (stored) stored.analysis = analysis;
          }
          p.index += batch.length;
          if (p.index >= snapshot.runs.length) {
            p.index = 0;
            if (isSnapshot) {
              p.step = "done";
              p.status = "done";
            } else {
              p.step = "diagnosing";
            }
          }
        };
      }
      case "diagnosing": {
        const fresh = await readStore({ auditId });
        const runIds = new Set(snapshot.runs.map((r) => r.id));
        const result = await diagnose({
          auditId,
          brand,
          facts: snapshot.facts,
          runs: snapshot.runs,
          claims: fresh.claims.filter((c) => runIds.has(c.auditRunId)),
          gaps: fresh.gaps.filter((g) => runIds.has(g.auditRunId)),
          pages: snapshot.pages ?? [],
          mode,
        });
        return (data, p) => {
          const oldIssues = new Set(data.issues.filter((i) => i.auditId === auditId).map((i) => i.id));
          const oldActions = new Set(data.actions.filter((a) => oldIssues.has(a.issueId)).map((a) => a.id));
          data.issues = data.issues.filter((i) => !oldIssues.has(i.id)).concat(result.issues);
          data.actions = data.actions.filter((a) => !oldActions.has(a.id)).concat(result.actions);
          data.drafts = data.drafts.filter((d) => !oldActions.has(d.actionId)).concat(result.drafts);
          // Deep audits also run the brand-name clarity check (2 extra questions); re-audits don't.
          if (audit.type === "deep") {
            p.step = "clarity";
          } else {
            p.step = "done";
            p.status = "done";
          }
        };
      }
      case "clarity": {
        // Brand-name clarity check: one question per step, each answer saved as it arrives.
        const asked = new Set((audit.clarity?.answers ?? []).map((a) => a.kind));
        const next = clarityQuestions(brand).find((q) => !asked.has(q.kind));
        const reply = !next
          ? null
          : mode.mode === "MOCK"
            ? (await mockDelay(), mockClarityAnswer(next.kind, brand))
            : await liveAnswer(next.question, mode).then((r) => ({ answer: r.answer, citations: r.citations, modelId: r.modelId }));
        return (data, p) => {
          const a = data.audits.find((x) => x.id === auditId)!;
          const answers = [...(a.clarity?.answers ?? [])];
          if (next && reply && !answers.some((x) => x.kind === next.kind)) {
            answers.push(readClarityAnswer({ kind: next.kind, question: next.question, ...reply }, brand));
          }
          a.clarity = { checkedAt: now(), mode: mode.mode, answers, risk: clarityRisk(answers) };
          if (answers.length >= 2) {
            p.step = "done";
            p.status = "done";
          }
        };
      }
      default:
        return () => undefined;
    }
  };

  // The work runs inside a time budget, so the request ends well before Vercel's 60-second limit.
  const outcome = await runWithStepContext(STEP_BUDGET_MS, async () => {
    let apply: Apply | null = null;
    let failure: unknown = null;
    for (let attempt = 0; attempt < 2 && !apply; attempt++) {
      try {
        apply = await work();
      } catch (err) {
        failure = err;
        if (err instanceof WaitAndRetry) break;
        // Live calls already retried busy/slow responses inside; a second round won't help.
        if (err instanceof NotConnectedError || err instanceof GeminiError || err instanceof TavilyError || err instanceof ThinSiteError) break;
        if (timeLeft() < MIN_CALL_MS) break;
      }
    }
    return { apply, failure, usage: stepUsage() };
  });
  const { apply, failure } = outcome;
  const step = progress.step;
  const answerRunId = step === "asking" ? `${auditId}-r${progress.index + 1}` : null;

  const status = await updateStore({ auditId }, (data) => {
    const { progress: p, audit: a } = load(data, auditId);
    // Cost logging: every call made in this step, whether or not the step finished.
    if (outcome.usage.length) {
      const at = now();
      a.usage = [
        ...(a.usage ?? []),
        ...outcome.usage.map((u) => ({
          ...u,
          step,
          at,
          ...(step === "clarity" && u.purpose === "answer" ? { purpose: "clarity" as const } : {}),
          ...(u.purpose === "answer" && answerRunId ? { runId: answerRunId } : {}),
        })),
      ];
    }
    if (apply) {
      apply(data, p);
      if (p.status !== "done") p.status = "running";
      p.error = null;
      p.errorCode = null;
      p.attempts = 0;
      p.waits = 0;
      p.retryAt = null;
    } else if (failure instanceof WaitAndRetry && (p.waits ?? 0) < MAX_WAITS_IN_A_ROW) {
      // Progress is kept; the browser calls again after the wait.
      p.status = "waiting";
      p.waits = (p.waits ?? 0) + 1;
      p.retryAt = new Date(Date.now() + failure.waitMs).toISOString();
      p.waitReason = failure.reason;
      p.error = null;
      p.errorCode = null;
      log.warn({ event: "step_waiting", auditId, step, kind: failure.reason, waitSeconds: Math.ceil(failure.waitMs / 1000) });
    } else {
      p.status = "failed";
      p.attempts += 1;
      p.waits = 0;
      p.retryAt = null;
      p.error =
        failure instanceof WaitAndRetry
          ? GEMINI_ERROR_MESSAGES[failure.reason === "rate_limit" ? "quota" : "timeout"]
          : friendlyError(failure);
      p.errorCode =
        failure instanceof GeminiError && failure.kind === "grounding_unavailable"
          ? "grounding_unavailable"
          : failure instanceof ThinSiteError
            ? "thin_site"
            : null;
      if (failure) log.error({ event: "step_failed", auditId, step, kind: errorKind(failure), message: (failure as Error).message });
    }
    p.updatedAt = now();
    return toStatus(p);
  });
  // Funnel: an audit just finished.
  if (status.status === "done" && audit.type !== "re_audit") {
    await track(audit.type === "snapshot" ? "snapshot_completed" : "deep_audit_completed", { userId: brand.ownerId, props: { mode: mode.mode } });
  }
  return status;
}

function friendlyError(err: unknown): string {
  if (err instanceof NotConnectedError || err instanceof ThinSiteError) return err.message;
  if (err instanceof GeminiError) return GEMINI_ERROR_MESSAGES[err.kind];
  if (err instanceof TavilyError) {
    return err.status === 401 || err.status === 403
      ? "MarCo couldn't read the website: the Tavily API key was rejected."
      : "MarCo couldn't read the website just now (the page reader is busy or the site didn't respond). Your progress is saved, so please try again.";
  }
  const detail = err instanceof Error ? err.message : "";
  const base = "Something went wrong while running your snapshot. Your progress is saved, so you can try again.";
  return detail ? `${base} Details: ${detail}` : base;
}

/**
 * The customer chose "Run as simulation instead" after grounding was unavailable.
 * The audit switches to SIMULATION (labelled everywhere), its answers so far are
 * discarded so every answer comes from the same mode, and it carries on asking.
 * Only ever called from that explicit button; MarCo never switches modes on its own.
 */
export async function switchToSimulation(auditId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!process.env.TAVILY_API_KEY?.trim()) return { ok: false, error: "Simulation needs a Tavily API key, which isn't set." };
  return updateStore({ auditId }, (data) => {
    const audit = data.audits.find((a) => a.id === auditId);
    const p = data.progress.find((x) => x.auditId === auditId);
    if (!audit || !p) return { ok: false as const, error: "We couldn't find that audit." };
    if (audit.mode !== "GEMINI_AUDIT") return { ok: false as const, error: "Only a Gemini audit can switch to simulation." };
    const runIds = new Set(data.auditRuns.filter((r) => r.auditId === auditId).map((r) => r.id));
    data.auditRuns = data.auditRuns.filter((r) => !runIds.has(r.id));
    data.claims = data.claims.filter((c) => !runIds.has(c.auditRunId));
    data.gaps = data.gaps.filter((g) => !runIds.has(g.auditRunId));
    audit.mode = "SIMULATION";
    if (p.step === "asking" || p.step === "classifying" || p.step === "diagnosing") {
      p.step = "asking";
      p.index = 0;
    }
    p.status = "running";
    p.error = null;
    p.errorCode = null;
    p.attempts = 0;
    p.updatedAt = now();
    return { ok: true as const };
  });
}

// One step at a time per snapshot, even if the browser sends duplicate requests.
const inFlight = new Map<string, Promise<SnapshotStatus>>();

export function advanceSnapshot(auditId: string, mode: ModeInfo = getMode()): Promise<SnapshotStatus> {
  const existing = inFlight.get(auditId);
  if (existing) return existing;
  const p = runStep(auditId, mode).finally(() => inFlight.delete(auditId));
  inFlight.set(auditId, p);
  return p;
}

/** Runs every remaining step (used by tests and scripts). */
export async function runSnapshotToEnd(auditId: string, mode: ModeInfo = getMode()): Promise<SnapshotStatus> {
  for (let i = 0; i < 100; i++) {
    const s = await advanceSnapshot(auditId, mode);
    if (s.status !== "running") return s;
  }
  throw new Error("Snapshot did not finish.");
}
