/**
 * Per-step context (server-side only), carried through async calls without
 * passing it to every function:
 *  - a time budget, so one step request never runs past Vercel's 60-second
 *    limit (each wait and call checks how much time is left);
 *  - a usage log, so every Gemini and Tavily call made during the step is
 *    recorded with the audit (tokens, searches, credits, estimated cost).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { UsageRecord } from "@/lib/types";

/** The longest a single step request may run. Vercel stops functions at 60 seconds. */
export const STEP_BUDGET_MS = 50_000;
/** A Gemini or Tavily call isn't started with less time than this left. */
export const MIN_CALL_MS = 12_000;

type StepContext = { deadline: number; usage: Omit<UsageRecord, "step" | "at">[] };

const storage = new AsyncLocalStorage<StepContext>();

export function runWithStepContext<T>(budgetMs: number, fn: () => Promise<T>): Promise<T> {
  return storage.run({ deadline: Date.now() + budgetMs, usage: [] }, fn);
}

/** Milliseconds left in this step's budget (Infinity outside a step, e.g. scripts). */
export function timeLeft(): number {
  const ctx = storage.getStore();
  return ctx ? ctx.deadline - Date.now() : Infinity;
}

/** Records one call's usage in the current step (ignored outside a step). */
export function recordUsage(record: Omit<UsageRecord, "step" | "at">): void {
  storage.getStore()?.usage.push(record);
}

/** The usage recorded so far in the current step. */
export function stepUsage(): Omit<UsageRecord, "step" | "at">[] {
  return [...(storage.getStore()?.usage ?? [])];
}

/**
 * Thrown when the step should stop and be called again later: a rate-limit
 * wait (plus the call after it) wouldn't fit in the time left. Progress is
 * saved and the browser retries after `waitMs`.
 */
export class WaitAndRetry extends Error {
  constructor(
    public waitMs: number,
    public reason: "rate_limit" | "time_budget",
  ) {
    super(reason === "rate_limit" ? `Rate limit: retry in ${Math.ceil(waitMs / 1000)}s` : "Step time budget used up");
    this.name = "WaitAndRetry";
  }
}
