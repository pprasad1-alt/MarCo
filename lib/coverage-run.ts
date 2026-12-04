/**
 * Runs the website coverage check for one audit, a batch at a time inside the step time budget.
 * Each batch is merged into the saved report when it succeeds; a finished report is never re-run.
 */
import { checkReading, coverageBatches, mergeBatches, readCoverageBatch } from "@/lib/coverage";
import { GEMINI_ERROR_MESSAGES, GeminiError, generateJson } from "@/lib/gemini";
import { log, errorKind } from "@/lib/log";
import { getMode } from "@/lib/mode";
import { MIN_CALL_MS, runWithStepContext, STEP_BUDGET_MS, stepUsage, timeLeft, WaitAndRetry } from "@/lib/step-context";
import { readStore, updateStore } from "@/lib/store";
import type { CoverageReport } from "@/lib/types";

export type CoverageRun = { ok: true; report: CoverageReport; done: boolean } | { ok: false; status: number; error: string; waitSeconds?: number };

export async function runCoverage(auditId: string, call: typeof generateJson = generateJson): Promise<CoverageRun> {
  const data = await readStore({ auditId });
  const audit = data.audits.find((a) => a.id === auditId);
  const brand = audit && data.brands.find((b) => b.id === audit.brandId);
  if (!audit || !brand) return { ok: false, status: 404, error: "We couldn't find that audit." };
  if (data.progress.find((p) => p.auditId === auditId)?.status !== "done") return { ok: false, status: 400, error: "The audit hasn't finished yet." };
  if (!brand.factsReviewedAt) return { ok: false, status: 400, error: "Confirm your facts first, then check your website coverage." };
  const questions = audit.questions ?? [];
  if (questions.length === 0) return { ok: false, status: 400, error: "This audit has no saved questions to check." };
  const pages = data.extractionCache[brand.url]?.pages ?? [];
  if (pages.length === 0) return { ok: false, status: 400, error: "MarCo has no saved pages from your website to check. Run a new snapshot first." };
  if (audit.coverage && audit.coverage.batchesDone >= audit.coverage.batches) return { ok: true, report: audit.coverage, done: true };

  const mode = audit.mode ?? (getMode().mode === "MOCK" ? "MOCK" : "GEMINI_AUDIT");
  const batches = coverageBatches(pages);
  const start = audit.coverage?.batchesDone ?? 0;

  const outcome = await runWithStepContext(STEP_BUDGET_MS, async () => {
    const parts: ReturnType<typeof checkReading>[] = [];
    let failure: unknown = null;
    for (let i = start; i < batches.length; i++) {
      if (i > start && timeLeft() < MIN_CALL_MS * 2) break;
      try {
        const reading = await readCoverageBatch({ mode, brandName: brand.name, questions, pages: batches[i], call });
        parts.push(checkReading(reading, questions, batches[i]));
      } catch (err) {
        failure = err;
        break;
      }
    }
    return { parts, failure, usage: stepUsage() };
  });

  const saved = await updateStore({ auditId }, (d) => {
    const a = d.audits.find((x) => x.id === auditId)!;
    if (outcome.usage.length) {
      const at = new Date().toISOString();
      a.usage = [...(a.usage ?? []), ...outcome.usage.map((u) => ({ ...u, step: "coverage", at }))];
    }
    if (outcome.parts.length === 0) return a.coverage ?? null;
    const previous = a.coverage;
    const merged = mergeBatches([
      ...(previous ? [{ results: previous.results, conflicts: previous.conflicts.map((c) => ({ ...c, question: null })) }] : []),
      ...outcome.parts,
    ]);
    a.coverage = {
      checkedAt: new Date().toISOString(),
      mode,
      modelId: mode === "MOCK" ? "mock-fixture" : (outcome.usage.find((u) => u.purpose === "coverage")?.model ?? null),
      pagesRead: pages.map((p) => p.url),
      results: merged.results,
      conflicts: merged.conflicts,
      batchesDone: start + outcome.parts.length,
      batches: batches.length,
    };
    return a.coverage;
  });

  if (outcome.failure) {
    const err = outcome.failure;
    log.warn({ event: "coverage_failed", auditId, step: "coverage", kind: errorKind(err) });
    if (err instanceof WaitAndRetry) return { ok: false, status: 429, error: "Waiting for Gemini’s rate limit. Try again in a minute.", waitSeconds: Math.ceil(err.waitMs / 1000) };
    const message = err instanceof GeminiError ? GEMINI_ERROR_MESSAGES[err.kind] : "MarCo couldn't check your website coverage. Please try again.";
    return { ok: false, status: 502, error: message };
  }
  return { ok: true, report: saved!, done: saved!.batchesDone >= saved!.batches };
}
