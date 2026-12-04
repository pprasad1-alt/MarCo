/**
 * "Share this snapshot": a random, unguessable link to a public view of a finished
 * snapshot. Only the token's SHA-256 is stored, so a database leak can't recreate links.
 *
 * The public view shows only public-source findings: the AI's answers, whether the
 * company was mentioned, competitors, citations, and comparisons with facts exactly as
 * read from the company's own public website. It never shows facts the founder
 * confirmed, edited, rejected or added, drafts, or deep audits; every finding stays
 * "potential".
 */
import { withoutVoice } from "@/lib/brand-voice";
import { hashToken, newToken } from "@/lib/access";
import { classifyAnswer } from "@/lib/classify";
import { getPrompt } from "@/lib/prompts";
import { buildSnapshotResults, type SnapshotResults } from "@/lib/results";
import { getSnapshotBundle, storeBackend, type SnapshotBundle } from "@/lib/store";
import type { Claim, Fact, Gap, ShareLink } from "@/lib/types";

export const SHARE_DAYS = 30;

export async function createShareLink(
  bundle: Pick<SnapshotBundle, "audit" | "brand" | "progress">,
  ownerId: string,
  now = new Date(),
): Promise<{ ok: true; token: string; link: ShareLink } | { ok: false; error: string }> {
  if (bundle.audit.type !== "snapshot") return { ok: false, error: "Only a free snapshot can be shared." };
  if (bundle.progress?.status !== "done") return { ok: false, error: "Wait for the snapshot to finish before sharing it." };
  const token = newToken();
  const link: ShareLink = {
    id: hashToken(token),
    brandId: bundle.audit.brandId,
    auditId: bundle.audit.id,
    ownerId,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SHARE_DAYS * 86_400_000).toISOString(),
    revokedAt: null,
  };
  await storeBackend().createShareLink(link);
  return { ok: true, token, link };
}

export type SharedView =
  | { ok: true; link: ShareLink; bundle: SnapshotBundle; results: SnapshotResults }
  | { ok: false; reason: "not_found" | "revoked" | "expired" };

export function linkStatus(link: ShareLink, now = new Date()): "active" | "revoked" | "expired" {
  if (link.revokedAt) return "revoked";
  return new Date(link.expiresAt).getTime() <= now.getTime() ? "expired" : "active";
}

/** Facts exactly as read from the public website: never edited, rejected or added by the founder, and shown unconfirmed. */
export function publicFacts(facts: Fact[]): Fact[] {
  return facts.filter((f) => f.version === 1 && !f.rejected && !f.addedByFounder && f.sourceUrl).map((f) => ({ ...f, confirmed: false, confirmedAt: null }));
}

/** Findings recomputed against public-source facts only, all "potential". */
export function publicResults(bundle: SnapshotBundle): SnapshotResults {
  const facts = publicFacts(bundle.facts);
  const claims: Claim[] = [];
  const gaps: Gap[] = [];
  for (const run of bundle.runs) {
    if (run.analysis) {
      const r = classifyAnswer({ run, prompt: getPrompt(run.promptId), brandName: bundle.brand?.name ?? "", facts, analysis: run.analysis, factsReviewed: false });
      claims.push(...r.claims);
      gaps.push(...r.gaps);
    } else {
      // Older answers without a saved analysis: keep only what doesn't depend on facts.
      gaps.push(...bundle.gaps.filter((g) => g.auditRunId === run.id && g.type === "visibility").map((g) => ({ ...g, potential: true })));
    }
  }
  return buildSnapshotResults({ ...bundle, facts, claims, gaps });
}

export async function openSharedSnapshot(token: string, now = new Date()): Promise<SharedView> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return { ok: false, reason: "not_found" };
  const link = await storeBackend().getShareLink(hashToken(token));
  if (!link) return { ok: false, reason: "not_found" };
  const status = linkStatus(link, now);
  if (status !== "active") return { ok: false, reason: status };
  const found = await getSnapshotBundle(link.auditId);
  if (!found?.brand || found.audit.type !== "snapshot") return { ok: false, reason: "not_found" };
  // The brand voice is private: never part of what a share link can see.
  const bundle = withoutVoice(found);
  return { ok: true, link, bundle, results: publicResults(bundle) };
}
