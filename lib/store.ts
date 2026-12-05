/**
 * MarCo's data layer. Every read and write goes through these functions.
 *
 * Two backends, same data shapes (lib/types.ts):
 *  - Supabase (when SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY are set):
 *    relational tables (brands, facts, audits, audit_runs, claims, gaps, issues,
 *    actions, drafts, ...) with row-level security; one brand's records are saved
 *    together in one transaction with optimistic locking (a version number), so two
 *    servers saving at once never overwrite each other.
 *    Schema: supabase/schema.sql + supabase/phase2.sql. Server-side only: the secret key never reaches the browser.
 *  - Local JSON file (.data/marco-store.json) for development and tests.
 *
 * Callers pass a StoreKey saying which brand they need, so Supabase only loads
 * that brand's data. Everything one audit refers to lives inside the same brand.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { createSupabaseBackend } from "@/lib/store-supabase";
import type {
  AccountUsage,
  Action,
  Allowance,
  Audit,
  AuditRun,
  Brand,
  Claim,
  Draft,
  ExtractedPage,
  Fact,
  FindingFeedback,
  Gap,
  MarcoEvent,
  UsageRecord,
  WaitlistEntry,
  Issue,
  ShareLink,
  SnapshotProgress,
} from "@/lib/types";

export type StoreData = {
  brands: Brand[];
  facts: Fact[];
  audits: Audit[];
  auditRuns: AuditRun[];
  claims: Claim[];
  gaps: Gap[];
  issues: Issue[];
  actions: Action[];
  drafts: Draft[];
  progress: SnapshotProgress[];
  /** Website extraction cache, keyed by URL (audit runs are never cached). */
  extractionCache: Record<string, { pages: ExtractedPage[]; cachedAt: string }>;
};

/** Which brand's data a call needs. */
export type StoreKey =
  | { brandId: string }
  | { newBrandId: string }
  | { auditId: string }
  | { actionId: string }
  | { issueId: string };

export const emptyStore = (): StoreData => ({
  brands: [],
  facts: [],
  audits: [],
  auditRuns: [],
  claims: [],
  gaps: [],
  issues: [],
  actions: [],
  drafts: [],
  progress: [],
  extractionCache: {},
});

export interface StoreBackend {
  name: "file" | "supabase";
  update<T>(key: StoreKey, fn: (data: StoreData) => T | Promise<T>): Promise<T>;
  read(key: StoreKey): Promise<StoreData>;
  /** The brand id of the most recent sample report, if any. */
  getSampleBrandId(): Promise<string | null>;
  setSampleBrandId(brandId: string): Promise<void>;
  /** Brand ids that hold saved demo backups. */
  backupBrandIds(): Promise<string[]>;
  markBackup(brandId: string, auditId: string): Promise<void>;
  /** Brands owned by an account, newest first. */
  brandIdsOwnedBy(userId: string): Promise<string[]>;
  /** Unclaimed brands started in a browser holding this owner token (hash). */
  brandIdsWithToken(tokenHash: string): Promise<string[]>;
  createShareLink(link: ShareLink): Promise<void>;
  getShareLink(id: string): Promise<ShareLink | null>;
  listShareLinks(ownerId: string): Promise<ShareLink[]>;
  /** Revokes a link if it belongs to `ownerId`. Returns false if not found or not theirs. */
  revokeShareLink(id: string, ownerId: string): Promise<boolean>;
  /** Uses one free allowance if below `limit` (atomically). Returns false at the limit. */
  useAllowance(userId: string, kind: Allowance, limit: number): Promise<boolean>;
  refundAllowance(userId: string, kind: Allowance): Promise<void>;
  getUsage(userId: string): Promise<AccountUsage>;
  /** Deletes every brand (and everything in it), share link and usage record an account owns. */
  deleteUserData(userId: string): Promise<number>;
  /** Deletes one company and everything in it (audits, facts, drafts, brand voice, share links, feedback). */
  deleteBrand(brandId: string): Promise<boolean>;
  /** Saves (or replaces) one account's feedback on one finding. */
  saveFeedback(feedback: FindingFeedback): Promise<void>;
  listFeedback(auditId: string, ownerId: string): Promise<FindingFeedback[]>;
  /** Funnel events (Phase 4). */
  recordEvent(event: MarcoEvent): Promise<void>;
  listEvents(since: string): Promise<MarcoEvent[]>;
  /** Returns false if this email is already on that plan's waitlist. */
  joinWaitlist(entry: WaitlistEntry): Promise<boolean>;
  /** Everything the admin page needs, across all companies, since a date. */
  adminData(since: string): Promise<AdminData>;
  listProspects(): Promise<{ brandId: string; name: string; url: string; prospectAt: string; snapshotId: string | null }[]>;
}

export type AdminData = {
  audits: { id: string; brandId: string; type: Audit["type"]; mode: string | null; createdAt: string; usage: UsageRecord[] }[];
  publishedDrafts: { brandId: string; publishedAt: string }[];
  /** Draft revisions approved in the window, with the claim checks they were approved on. */
  approvedDrafts: { brandId: string; actionId: string; approvedAt: string; claimChecks: Draft["claimChecks"] }[];
  feedback: Pick<FindingFeedback, "verdict" | "reason" | "createdAt">[];
};


/** Removes these companies and everything in them (audits, facts, findings, drafts, share links, feedback). */
function removeBrands(doc: FileDoc, owned: Set<string>) {
      const audits = new Set(doc.audits.filter((a) => owned.has(a.brandId)).map((a) => a.id));
      const runs = new Set(doc.auditRuns.filter((r) => audits.has(r.auditId)).map((r) => r.id));
      const issues = new Set(doc.issues.filter((i) => audits.has(i.auditId)).map((i) => i.id));
      const actions = new Set(doc.actions.filter((a) => issues.has(a.issueId)).map((a) => a.id));
      const urls = new Set(doc.brands.filter((b) => owned.has(b.id)).map((b) => b.url));
      const stillUsed = new Set(doc.brands.filter((b) => !owned.has(b.id)).map((b) => b.url));
      doc.brands = doc.brands.filter((b) => !owned.has(b.id));
      doc.facts = doc.facts.filter((f) => !owned.has(f.brandId));
      doc.audits = doc.audits.filter((a) => !audits.has(a.id));
      doc.auditRuns = doc.auditRuns.filter((r) => !runs.has(r.id));
      doc.claims = doc.claims.filter((c) => !runs.has(c.auditRunId));
      doc.gaps = doc.gaps.filter((g) => !runs.has(g.auditRunId));
      doc.issues = doc.issues.filter((i) => !issues.has(i.id));
      doc.actions = doc.actions.filter((a) => !actions.has(a.id));
      doc.drafts = doc.drafts.filter((x) => !actions.has(x.actionId));
      doc.progress = doc.progress.filter((p) => !audits.has(p.auditId));
      for (const u of urls) if (!stillUsed.has(u)) delete doc.extractionCache[u];
      doc.shareLinks = (doc.shareLinks ?? []).filter((l) => !owned.has(l.brandId));
      doc.feedback = (doc.feedback ?? []).filter((f) => !owned.has(f.brandId));
}

// ---------------------------------------------------------------------------
// Local file backend
// ---------------------------------------------------------------------------

function dataFile(): string {
  if (process.env.MARCO_DATA_DIR) return path.join(process.env.MARCO_DATA_DIR, "marco-store.json");
  const dir = process.env.VERCEL ? "/tmp/marco" : path.join(process.cwd(), ".data");
  return path.join(dir, "marco-store.json");
}

type FileDoc = StoreData & {
  sampleBrandId?: string | null;
  shareLinks?: ShareLink[];
  usage?: Record<string, AccountUsage>;
  feedback?: FindingFeedback[];
  events?: MarcoEvent[];
  waitlist?: WaitlistEntry[];
};

const ZERO_USAGE: AccountUsage = { deepAudits: 0, drafts: 0, reaudits: 0 };

async function loadFile(): Promise<FileDoc> {
  try {
    const text = await fs.readFile(dataFile(), "utf8");
    return { ...emptyStore(), ...(JSON.parse(text) as Partial<FileDoc>) };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return emptyStore();
    throw err;
  }
}

async function saveFile(data: FileDoc): Promise<void> {
  const file = dataFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2));
  await fs.rename(tmp, file); // atomic replace: never leaves a half-written file
}

// Serialize writes within this server process so updates don't overwrite each other.
let queue: Promise<unknown> = Promise.resolve();

const fileBackend: StoreBackend = {
  name: "file",
  update(_key, fn) {
    const run = queue.then(async () => {
      const data = await loadFile();
      const result = await fn(data);
      await saveFile(data);
      return result;
    });
    queue = run.catch(() => undefined);
    return run;
  },
  async read() {
    await queue;
    return loadFile();
  },
  async getSampleBrandId() {
    return (await this.read({ brandId: "" }) as FileDoc).sampleBrandId ?? null;
  },
  async setSampleBrandId(brandId) {
    await this.update({ brandId }, (d) => {
      (d as FileDoc).sampleBrandId = brandId;
    });
  },
  async backupBrandIds() {
    const d = await loadFile();
    return [...new Set(d.audits.filter((a) => a.savedAsBackupAt).map((a) => a.brandId))];
  },
  async markBackup() {
    // The local file keeps everything in one document: the audit's own flag is enough.
  },
  async brandIdsOwnedBy(userId) {
    const d = await this.read({ brandId: "" });
    return d.brands.filter((b) => b.ownerId === userId).map((b) => b.id).reverse();
  },
  async brandIdsWithToken(tokenHash) {
    const d = await this.read({ brandId: "" });
    return d.brands.filter((b) => !b.ownerId && b.ownerTokenHash === tokenHash).map((b) => b.id);
  },
  async createShareLink(link) {
    await this.update({ brandId: link.brandId }, (d) => {
      const doc = d as FileDoc;
      doc.shareLinks = [...(doc.shareLinks ?? []), link];
    });
  },
  async getShareLink(id) {
    return ((await this.read({ brandId: "" })) as FileDoc).shareLinks?.find((l) => l.id === id) ?? null;
  },
  async listShareLinks(ownerId) {
    return (((await this.read({ brandId: "" })) as FileDoc).shareLinks ?? []).filter((l) => l.ownerId === ownerId).reverse();
  },
  async revokeShareLink(id, ownerId) {
    return this.update({ brandId: "" }, (d) => {
      const link = (d as FileDoc).shareLinks?.find((l) => l.id === id && l.ownerId === ownerId && !l.revokedAt);
      if (!link) return false;
      link.revokedAt = new Date().toISOString();
      return true;
    });
  },
  async useAllowance(userId, kind, limit) {
    return this.update({ brandId: "" }, (d) => {
      const doc = d as FileDoc;
      const u = { ...ZERO_USAGE, ...doc.usage?.[userId] };
      if (u[kind] >= limit) return false;
      doc.usage = { ...doc.usage, [userId]: { ...u, [kind]: u[kind] + 1 } };
      return true;
    });
  },
  async refundAllowance(userId, kind) {
    await this.update({ brandId: "" }, (d) => {
      const doc = d as FileDoc;
      const u = { ...ZERO_USAGE, ...doc.usage?.[userId] };
      doc.usage = { ...doc.usage, [userId]: { ...u, [kind]: Math.max(0, u[kind] - 1) } };
    });
  },
  async getUsage(userId) {
    return { ...ZERO_USAGE, ...((await this.read({ brandId: "" })) as FileDoc).usage?.[userId] };
  },
  async deleteUserData(userId) {
    return this.update({ brandId: "" }, (d) => {
      const doc = d as FileDoc;
      const owned = new Set(doc.brands.filter((b) => b.ownerId === userId).map((b) => b.id));
      removeBrands(doc, owned);
      doc.shareLinks = (doc.shareLinks ?? []).filter((l) => l.ownerId !== userId && !owned.has(l.brandId));
      if (doc.usage) delete doc.usage[userId];
      doc.feedback = (doc.feedback ?? []).filter((f) => f.ownerId !== userId);
      doc.waitlist = (doc.waitlist ?? []).filter((w) => w.userId !== userId);
      doc.events = (doc.events ?? []).filter((e) => e.userId !== userId);
      return owned.size;
    });
  },
  async deleteBrand(brandId) {
    return this.update({ brandId: "" }, (d) => {
      const doc = d as FileDoc;
      if (!doc.brands.some((b) => b.id === brandId)) return false;
      removeBrands(doc, new Set([brandId]));
      return true;
    });
  },
  async saveFeedback(feedback) {
    await this.update({ brandId: feedback.brandId }, (d) => {
      const doc = d as FileDoc;
      doc.feedback = [...(doc.feedback ?? []).filter((f) => !(f.ownerId === feedback.ownerId && f.findingId === feedback.findingId)), feedback];
    });
  },
  async listFeedback(auditId, ownerId) {
    return (((await this.read({ brandId: "" })) as FileDoc).feedback ?? []).filter((f) => f.auditId === auditId && f.ownerId === ownerId);
  },
  async recordEvent(event) {
    await this.update({ brandId: "" }, (d) => {
      const doc = d as FileDoc;
      doc.events = [...(doc.events ?? []), event].slice(-20000);
    });
  },
  async listEvents(since) {
    return (((await this.read({ brandId: "" })) as FileDoc).events ?? []).filter((e) => e.createdAt >= since);
  },
  async joinWaitlist(entry) {
    return this.update({ brandId: "" }, (d) => {
      const doc = d as FileDoc;
      if ((doc.waitlist ?? []).some((w) => w.email === entry.email && w.plan === entry.plan)) return false;
      doc.waitlist = [...(doc.waitlist ?? []), entry];
      return true;
    });
  },
  async adminData(since) {
    const d = (await this.read({ brandId: "" })) as FileDoc;
    const draftBrand = (actionId: string) => {
      const action = d.actions.find((a) => a.id === actionId);
      const issue = action && d.issues.find((i) => i.id === action.issueId);
      return (issue && d.audits.find((a) => a.id === issue.auditId)?.brandId) ?? "";
    };
    return {
      audits: d.audits
        .filter((a) => a.createdAt >= since)
        .map((a) => ({ id: a.id, brandId: a.brandId, type: a.type, mode: a.mode ?? null, createdAt: a.createdAt, usage: a.usage ?? [] })),
      publishedDrafts: d.drafts
        .filter((x) => x.publishedAt && x.publishedAt >= since)
        .map((x) => ({ brandId: draftBrand(x.actionId), publishedAt: x.publishedAt! })),
      approvedDrafts: d.drafts
        .filter((x) => x.approvedAt && x.approvedAt >= since)
        .map((x) => ({ brandId: draftBrand(x.actionId), actionId: x.actionId, approvedAt: x.approvedAt!, claimChecks: x.claimChecks })),
      feedback: (d.feedback ?? []).filter((f) => f.createdAt >= since).map((f) => ({ verdict: f.verdict, reason: f.reason, createdAt: f.createdAt })),
    };
  },
  async listProspects() {
    const d = (await this.read({ brandId: "" })) as FileDoc;
    return d.brands
      .filter((b) => b.prospectAt)
      .map((b) => ({
        brandId: b.id,
        name: b.name,
        url: b.url,
        prospectAt: b.prospectAt!,
        snapshotId: d.audits.find((a) => a.brandId === b.id && a.type === "snapshot")?.id ?? null,
      }))
      .sort((x, y) => y.prospectAt.localeCompare(x.prospectAt));
  },
};

// ---------------------------------------------------------------------------
// Backend selection
// ---------------------------------------------------------------------------

let supabase: StoreBackend | null = null;

export function storeBackend(): StoreBackend {
  // SUPABASE_URL (server-only) is preferred; NEXT_PUBLIC_SUPABASE_URL also works. The URL isn't secret either way.
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (url && key) {
    supabase ??= createSupabaseBackend(url, key);
    return supabase;
  }
  return fileBackend;
}

/** Read-modify-write. The callback mutates the data and may run again if another server saved first. */
export function updateStore<T>(key: StoreKey, fn: (data: StoreData) => T | Promise<T>): Promise<T> {
  return storeBackend().update(key, fn);
}

export function readStore(key: StoreKey): Promise<StoreData> {
  return storeBackend().read(key);
}

// ---------------------------------------------------------------------------
// Bundles used by pages
// ---------------------------------------------------------------------------

/** Everything needed to show one audit (snapshot or deep). Returns null if it doesn't exist. */
export async function getSnapshotBundle(auditId: string) {
  return bundleFrom(await readStore({ auditId }), auditId);
}

export function bundleFrom(data: StoreData, auditId: string) {
  const audit = data.audits.find((a) => a.id === auditId);
  if (!audit) return null;
  const brand = data.brands.find((b) => b.id === audit.brandId) ?? null;
  // Kept in the order the questions were asked.
  const runs = data.auditRuns.filter((r) => r.auditId === auditId);
  const runIds = new Set(runs.map((r) => r.id));
  return {
    audit,
    brand,
    facts: brand ? data.facts.filter((f) => f.brandId === brand.id) : [],
    runs,
    claims: data.claims.filter((c) => runIds.has(c.auditRunId)),
    gaps: data.gaps.filter((g) => runIds.has(g.auditRunId)),
    issues: data.issues.filter((i) => i.auditId === auditId),
    actions: data.actions.filter((a) => data.issues.some((i) => i.id === a.issueId && i.auditId === auditId)),
    drafts: data.drafts.filter((d) => data.actions.some((a) => a.id === d.actionId)),
    extraction: brand ? data.extractionCache[brand.url]?.pages ?? [] : [],
    progress: data.progress.find((p) => p.auditId === auditId) ?? null,
  };
}
export type SnapshotBundle = NonNullable<ReturnType<typeof bundleFrom>>;

/** The action, its issue, the audit bundle, and the latest draft revision. */
export async function getActionBundle(actionId: string) {
  const data = await readStore({ actionId });
  const action = data.actions.find((a) => a.id === actionId);
  const issue = action && data.issues.find((i) => i.id === action.issueId);
  const bundle = issue && bundleFrom(data, issue.auditId);
  if (!action || !issue || !bundle) return null;
  const drafts = data.drafts.filter((d) => d.actionId === actionId).sort((a, b) => a.revisionNumber - b.revisionNumber);
  return { action, issue, bundle, drafts, latestDraft: drafts.at(-1) ?? null };
}

/** Saved demo backups, newest first: audit, brand and when it ran. */
export async function listBackups() {
  const backend = storeBackend();
  const out: { auditId: string; brandId: string; type: string; brandName: string; url: string; createdAt: string; savedAt: string; focusArea: string | null; correctionIds: string[] }[] = [];
  for (const brandId of await backend.backupBrandIds()) {
    const data = await backend.read({ brandId });
    for (const a of data.audits.filter((x) => x.savedAsBackupAt && x.brandId === brandId)) {
      const brand = data.brands.find((b) => b.id === a.brandId);
      out.push({
        auditId: a.id,
        brandId,
        type: a.type,
        brandName: brand?.name ?? "",
        url: brand?.url ?? "",
        createdAt: a.createdAt,
        savedAt: a.savedAsBackupAt!,
        focusArea: a.focusArea,
        // Deep audits and re-audits: the corrections (action card + draft) saved with them.
        correctionIds: data.actions
          .filter((x) => x.outcome === "correction" && data.issues.some((i) => i.id === x.issueId && i.auditId === a.id))
          .map((x) => x.id),
      });
    }
  }
  return out.sort((x, y) => y.savedAt.localeCompare(x.savedAt));
}

/** The most recent finished sample snapshot, if any (for "See a sample report"). */
export async function findFinishedSample(sampleUrl: string): Promise<string | null> {
  const backend = storeBackend();
  const brandId = backend.name === "file" ? null : await backend.getSampleBrandId();
  if (backend.name === "supabase" && !brandId) return null;
  const data = await backend.read(brandId ? { brandId } : { brandId: "" });
  // Only the public sample, never someone's private "try the full flow" copy.
  const sampleBrands = new Set(data.brands.filter((b) => b.url === sampleUrl && b.visibility === "public").map((b) => b.id));
  const done = data.audits
    .filter((a) => a.type === "snapshot" && sampleBrands.has(a.brandId))
    .filter((a) => data.progress.find((p) => p.auditId === a.id)?.status === "done")
    .filter((a) => data.auditRuns.some((r) => r.auditId === a.id && r.mode === "MOCK"))
    .at(-1);
  return done?.id ?? null;
}
