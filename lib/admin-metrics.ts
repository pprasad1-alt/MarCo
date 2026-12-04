/**
 * Numbers for /admin (admins only): the funnel, cost per audit, finding feedback,
 * the pricing test, eval history and the north-star metric.
 * Sample-data (mock) activity is left out unless asked for.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { summarizeCosts } from "@/lib/costs";
import { FEEDBACK_REASONS, type EventName, type FeedbackReason, type MarcoEvent } from "@/lib/types";
import type { AdminData } from "@/lib/store";

export const FUNNEL_STEPS: { name: EventName; label: string }[] = [
  { name: "landing_viewed", label: "Landing viewed" },
  { name: "snapshot_started", label: "Snapshot started" },
  { name: "snapshot_completed", label: "Snapshot completed" },
  { name: "share_link_created", label: "Share link created" },
  { name: "signup", label: "Signed up" },
  { name: "facts_confirmed", label: "Facts confirmed" },
  { name: "deep_audit_started", label: "Deep audit started" },
  { name: "deep_audit_completed", label: "Deep audit completed" },
  { name: "action_card_opened", label: "Action card opened" },
  { name: "draft_generated", label: "Draft opened" },
  { name: "draft_approved", label: "Draft approved" },
  { name: "exported", label: "Exported" },
  { name: "marked_published", label: "Marked published" },
  { name: "reaudit_run", label: "Re-audit run" },
  { name: "pricing_viewed", label: "Pricing viewed" },
  { name: "waitlist_joined", label: "Joined waitlist" },
];

const isSample = (e: MarcoEvent) => e.props.mode === "MOCK" || e.props.mock === true;

export function funnel(events: MarcoEvent[], since: string, includeSample = false) {
  const inWindow = events.filter((e) => e.createdAt >= since && (includeSample || !isSample(e)));
  return FUNNEL_STEPS.map((step, i) => {
    const count = inWindow.filter((e) => e.name === step.name).length;
    const prev = i > 0 ? inWindow.filter((e) => e.name === FUNNEL_STEPS[i - 1].name).length : null;
    return { ...step, count, fromPrevious: prev ? count / prev : null };
  });
}

export function priceTest(events: MarcoEvent[], since: string) {
  const inWindow = events.filter((e) => e.createdAt >= since);
  return [49, 79].map((price) => {
    // Views and joins while MARCO_PRICE pinned the price (demos) aren't part of the test.
    const views = inWindow.filter((e) => e.name === "pricing_viewed" && e.props.price === price && !e.props.pinned).length;
    const joins = inWindow.filter((e) => e.name === "waitlist_joined" && e.props.starterPrice === price && !e.props.pinned).length;
    return { price, views, joins, rate: views ? joins / views : null };
  });
}

export function costPerAudit(data: AdminData) {
  return (["snapshot", "deep", "re_audit"] as const).map((type) => {
    const audits = data.audits.filter((a) => a.type === type && a.mode !== "MOCK" && a.usage.length > 0);
    const sums = audits.map((a) => summarizeCosts(a.usage));
    const total = sums.reduce((s, c) => s + c.totalUsd, 0);
    return {
      type,
      audits: audits.length,
      averageUsd: audits.length ? total / audits.length : null,
      averageGeminiCalls: audits.length ? sums.reduce((s, c) => s + c.geminiCalls, 0) / audits.length : null,
      unknownRateCalls: sums.reduce((s, c) => s + c.unknownRateCalls, 0),
    };
  });
}

export function feedbackStats(data: AdminData) {
  const yes = data.feedback.filter((f) => f.verdict === "yes").length;
  const no = data.feedback.filter((f) => f.verdict === "no");
  const reasons = FEEDBACK_REASONS.map((reason) => ({ reason, count: no.filter((f) => f.reason === reason).length }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count) as { reason: FeedbackReason; count: number }[];
  return { yes, no: no.length, total: yes + no.length, topNoReasons: reasons };
}

/** North star: corrections marked published per active company (a company with a live audit in the window). */
/** A draft approved with confirmed evidence: every sentence checked and linked to a confirmed fact or a source. */
export function hasConfirmedEvidence(checks: AdminData["approvedDrafts"][number]["claimChecks"]): boolean {
  return checks.length > 0 && checks.every((c) => c.supported && (c.factId || c.sourceUrl));
}

/**
 * North star: corrections approved with confirmed evidence (counted once per correction), per active
 * company (a company with a live audit in the window). Outcome below it: corrections marked published.
 */
export function northStar(data: AdminData) {
  const active = new Set(data.audits.filter((a) => a.mode !== "MOCK").map((a) => a.brandId));
  const approved = new Set(
    data.approvedDrafts.filter((d) => active.has(d.brandId) && hasConfirmedEvidence(d.claimChecks)).map((d) => d.actionId),
  ).size;
  const published = data.publishedDrafts.filter((d) => active.has(d.brandId)).length;
  const per = (n: number) => (active.size ? n / active.size : null);
  return { approved, approvedPerCompany: per(approved), published, perCompany: per(published), activeCompanies: active.size };
}

export type EvalRun = { file: string; ranAt: string; model: string; libraryVersion: number; analysisPromptVersion: string; falseInaccurate: number; omissionsAsErrors: number; examples: number };

export async function evalHistory(dir = path.join(process.cwd(), "evals/results")): Promise<EvalRun[]> {
  const files = await fs.readdir(dir).catch(() => [] as string[]);
  const runs: EvalRun[] = [];
  for (const file of files.filter((f) => f.endsWith(".json"))) {
    try {
      const r = JSON.parse(await fs.readFile(path.join(dir, file), "utf8"));
      runs.push({
        file,
        ranAt: r.ranAt,
        model: r.model,
        libraryVersion: r.libraryVersion,
        analysisPromptVersion: r.analysisPromptVersion,
        falseInaccurate: r.score.falseInaccurate.length,
        omissionsAsErrors: r.score.omissionsAsErrors.length,
        examples: r.score.examples,
      });
    } catch {
      // A malformed file is skipped, never shown as a result.
    }
  }
  return runs.sort((a, b) => b.ranAt.localeCompare(a.ranAt));
}

/** The 7- and 30-day windows, as ISO times. */
export function adminWindows(now = new Date()): { since7: string; since30: string } {
  return {
    since7: new Date(now.getTime() - 7 * 86_400_000).toISOString(),
    since30: new Date(now.getTime() - 30 * 86_400_000).toISOString(),
  };
}
