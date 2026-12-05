/**
 * Supabase backend for lib/store.ts (server-side only, secret key), using the
 * relational tables from supabase/phase2.sql through Supabase's REST API with
 * plain fetch.
 *
 * One brand's records are loaded with `marco_load` and saved with `marco_save`,
 * which writes every table in a single transaction and only if nobody saved
 * since (a version number), so concurrent saves never overwrite each other.
 */
import type { AdminData, StoreBackend, StoreData, StoreKey } from "@/lib/store";
import type { AccountUsage, Allowance, Draft, FindingFeedback, MarcoEvent, ShareLink, UsageRecord } from "@/lib/types";

export class StoreError extends Error {}

const MAX_ATTEMPTS = 6;

function emptyData(): StoreData {
  return {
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
  };
}

const ALLOWANCE_COLUMNS: Record<Allowance, string> = { deepAudits: "deep_audits", drafts: "drafts", reaudits: "reaudits" };

type ShareRow = { id: string; brand_id: string; audit_id: string; owner_id: string; created_at: string; expires_at: string; revoked_at: string | null };
const shareFromRow = (r: ShareRow): ShareLink => ({
  id: r.id,
  brandId: r.brand_id,
  auditId: r.audit_id,
  ownerId: r.owner_id,
  createdAt: new Date(r.created_at).toISOString(),
  expiresAt: new Date(r.expires_at).toISOString(),
  revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null,
});

export function createSupabaseBackend(baseUrl: string, secretKey: string, fetchImpl: typeof fetch = fetch): StoreBackend {
  const root = baseUrl.replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
  const rest = `${root}/rest/v1`;
  const headers = (extra: Record<string, string> = {}): Record<string, string> => ({
    apikey: secretKey,
    // Legacy JWT keys also go in Authorization; new "sb_secret_" keys go in apikey only.
    ...(secretKey.startsWith("eyJ") ? { Authorization: `Bearer ${secretKey}` } : {}),
    "Content-Type": "application/json",
    ...extra,
  });

  async function call(pathAndQuery: string, init: RequestInit = {}, what = "reading data"): Promise<unknown> {
    let res: Response;
    try {
      res = await fetchImpl(`${rest}/${pathAndQuery}`, { ...init, headers: headers(init.headers as Record<string, string>), cache: "no-store" });
    } catch (err) {
      throw new StoreError("Couldn't reach the database. Please try again.", { cause: err });
    }
    const text = await res.text();
    if (!res.ok) throw new StoreError(`Database error while ${what} (HTTP ${res.status}). ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  }
  const rpc = (fn: string, args: Record<string, unknown>, what: string) =>
    call(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) }, what);

  async function brandIdFor(key: StoreKey): Promise<string | null> {
    if ("brandId" in key) return key.brandId || null;
    if ("newBrandId" in key) return key.newBrandId;
    const [kind, id] = "auditId" in key ? ["audit", key.auditId] : "actionId" in key ? ["action", key.actionId] : ["issue", key.issueId];
    return ((await rpc("marco_brand_of", { p_kind: kind, p_id: id }, "looking up a record")) as string | null) ?? null;
  }

  async function load(brandId: string): Promise<{ version: number; data: StoreData } | null> {
    const row = (await rpc("marco_load", { p_brand_id: brandId }, "loading data")) as { version: number; data: StoreData } | null;
    return row ? { version: row.version, data: { ...emptyData(), ...row.data } } : null;
  }

  const ids = (rows: unknown) => [...new Set((rows as { id: string }[]).map((r) => r.id))];

  return {
    name: "supabase",

    async update(key, fn) {
      const brandId = await brandIdFor(key);
      if (!brandId) return fn(emptyData()); // unknown id: the caller reports "not found"; nothing is saved
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const row = await load(brandId);
        const data = row ? row.data : emptyData();
        const before = JSON.stringify(data);
        const result = await fn(data);
        if (JSON.stringify(data) === before) return result; // nothing changed
        if (!data.brands.some((b) => b.id === brandId)) return result; // nothing to save for an unknown brand
        const saved = await rpc("marco_save", { p_brand_id: brandId, p_expected_version: row?.version ?? 0, p_data: data }, "saving data");
        if (saved !== null) return result;
        // Another server saved first: wait a moment, reload, and run the change again.
        await new Promise((r) => setTimeout(r, 40 * (attempt + 1) + Math.random() * 40));
      }
      throw new StoreError("The database was busy. Please try again.");
    },

    async read(key) {
      const brandId = await brandIdFor(key);
      if (!brandId) return emptyData();
      return (await load(brandId))?.data ?? emptyData();
    },

    async getSampleBrandId() {
      const rows = (await call("settings?key=eq.sample_brand_id&select=value")) as { value: string }[];
      return rows[0]?.value ?? null;
    },

    async setSampleBrandId(brandId) {
      await call(
        "settings?on_conflict=key",
        { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key: "sample_brand_id", value: brandId }) },
        "saving the sample",
      );
    },

    async backupBrandIds() {
      const rows = (await call("audits?data->>savedAsBackupAt=not.is.null&select=brand_id")) as { brand_id: string }[];
      return [...new Set(rows.map((r) => r.brand_id))];
    },

    async markBackup() {
      // The audit's own savedAsBackupAt flag (saved with the brand) is what backupBrandIds finds.
    },

    async brandIdsOwnedBy(userId) {
      return ids(await call(`brands?owner_id=eq.${encodeURIComponent(userId)}&select=id&order=created_at.desc`));
    },

    async brandIdsWithToken(tokenHash) {
      return ids(await call(`brands?owner_token_hash=eq.${encodeURIComponent(tokenHash)}&owner_id=is.null&select=id`));
    },

    async createShareLink(link) {
      await call(
        "share_links",
        {
          method: "POST",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({
            id: link.id,
            brand_id: link.brandId,
            audit_id: link.auditId,
            owner_id: link.ownerId,
            created_at: link.createdAt,
            expires_at: link.expiresAt,
            revoked_at: link.revokedAt,
          }),
        },
        "creating a share link",
      );
    },

    async getShareLink(id) {
      const rows = (await call(`share_links?id=eq.${encodeURIComponent(id)}&select=*`)) as ShareRow[];
      return rows[0] ? shareFromRow(rows[0]) : null;
    },

    async listShareLinks(ownerId) {
      const rows = (await call(`share_links?owner_id=eq.${encodeURIComponent(ownerId)}&select=*&order=created_at.desc`)) as ShareRow[];
      return rows.map(shareFromRow);
    },

    async revokeShareLink(id, ownerId) {
      const rows = (await call(
        `share_links?id=eq.${encodeURIComponent(id)}&owner_id=eq.${encodeURIComponent(ownerId)}&revoked_at=is.null`,
        { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ revoked_at: new Date().toISOString() }) },
        "revoking a share link",
      )) as ShareRow[];
      return rows.length > 0;
    },

    async useAllowance(userId, kind, limit) {
      const n = await rpc("marco_use", { p_user: userId, p_kind: ALLOWANCE_COLUMNS[kind], p_limit: limit }, "checking your free allowance");
      return typeof n === "number";
    },

    async refundAllowance(userId, kind) {
      await rpc("marco_unuse", { p_user: userId, p_kind: ALLOWANCE_COLUMNS[kind] }, "updating your free allowance");
    },

    async getUsage(userId): Promise<AccountUsage> {
      const rows = (await call(`account_usage?user_id=eq.${encodeURIComponent(userId)}&select=*`)) as {
        deep_audits: number;
        drafts: number;
        reaudits: number;
      }[];
      const r = rows[0];
      return { deepAudits: r?.deep_audits ?? 0, drafts: r?.drafts ?? 0, reaudits: r?.reaudits ?? 0 };
    },

    async deleteBrand(brandId) {
      // Everything else (facts, audits, drafts, share links, feedback, cached pages) cascades from brands.
      const rows = (await call(`brands?id=eq.${encodeURIComponent(brandId)}`, { method: "DELETE", headers: { Prefer: "return=representation" } }, "deleting your data")) as unknown[];
      return rows.length > 0;
    },

    async deleteUserData(userId) {
      return ((await rpc("marco_delete_user_data", { p_user: userId }, "deleting your data")) as number) ?? 0;
    },

    async saveFeedback(f) {
      await call(
        "finding_feedback?on_conflict=owner_id,finding_id",
        {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify({
            id: f.id,
            owner_id: f.ownerId,
            brand_id: f.brandId,
            audit_id: f.auditId,
            finding_id: f.findingId,
            finding_type: f.findingType,
            label: f.label,
            potential: f.potential,
            verdict: f.verdict,
            reason: f.reason,
            note: f.note,
            model_id: f.modelId,
            prompt_id: f.promptId,
            prompt_version: f.promptVersion,
            analysis_prompt_version: f.analysisPromptVersion,
            created_at: f.createdAt,
            updated_at: new Date().toISOString(),
          }),
        },
        "saving your feedback",
      );
    },

    async recordEvent(e) {
      await call(
        "events",
        { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ name: e.name, user_id: e.userId, props: e.props, created_at: e.createdAt }) },
        "recording an event",
      );
    },

    async listEvents(since) {
      const rows = (await call(`events?created_at=gte.${encodeURIComponent(since)}&select=name,user_id,props,created_at&limit=100000`)) as {
        name: MarcoEvent["name"];
        user_id: string | null;
        props: MarcoEvent["props"];
        created_at: string;
      }[];
      return rows.map((r) => ({ name: r.name, userId: r.user_id, props: r.props ?? {}, createdAt: new Date(r.created_at).toISOString() }));
    },

    async joinWaitlist(entry) {
      const res = (await call(
        "waitlist?on_conflict=email,plan",
        {
          method: "POST",
          headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
          body: JSON.stringify({ email: entry.email, plan: entry.plan, price_seen: entry.priceSeen, user_id: entry.userId, created_at: entry.createdAt }),
        },
        "joining the waitlist",
      )) as unknown[] | null;
      return Array.isArray(res) && res.length > 0;
    },

    async adminData(since): Promise<AdminData> {
      const s = encodeURIComponent(since);
      const [audits, drafts, approved, feedback] = await Promise.all([
        call(`audits?created_at=gte.${s}&select=id,brand_id,type,mode,created_at,usage:data->usage&limit=100000`) as Promise<
          { id: string; brand_id: string; type: AdminData["audits"][number]["type"]; mode: string | null; created_at: string; usage: UsageRecord[] | null }[]
        >,
        call(`drafts?data->>publishedAt=gte.${s}&select=brand_id,published_at:data->>publishedAt&limit=100000`) as Promise<{ brand_id: string; published_at: string }[]>,
        call(`drafts?data->>approvedAt=gte.${s}&select=brand_id,action_id,approved_at:data->>approvedAt,claim_checks:data->claimChecks&limit=100000`) as Promise<
          { brand_id: string; action_id: string; approved_at: string; claim_checks: Draft["claimChecks"] | null }[]
        >,
        call(`finding_feedback?created_at=gte.${s}&select=verdict,reason,created_at&limit=100000`) as Promise<
          { verdict: "yes" | "no"; reason: FindingFeedback["reason"]; created_at: string }[]
        >,
      ]);
      return {
        audits: audits.map((a) => ({ id: a.id, brandId: a.brand_id, type: a.type, mode: a.mode, createdAt: new Date(a.created_at).toISOString(), usage: a.usage ?? [] })),
        publishedDrafts: drafts.map((d) => ({ brandId: d.brand_id, publishedAt: d.published_at })),
        approvedDrafts: approved.map((d) => ({ brandId: d.brand_id, actionId: d.action_id, approvedAt: d.approved_at, claimChecks: d.claim_checks ?? [] })),
        feedback: feedback.map((f) => ({ verdict: f.verdict, reason: f.reason, createdAt: new Date(f.created_at).toISOString() })),
      };
    },

    async listProspects() {
      const rows = (await call(`brands?data->>prospectAt=not.is.null&select=id,name,url,prospect_at:data->>prospectAt&order=created_at.desc`)) as {
        id: string;
        name: string;
        url: string;
        prospect_at: string;
      }[];
      const out = [];
      for (const r of rows) {
        const audits = (await call(`audits?brand_id=eq.${encodeURIComponent(r.id)}&type=eq.snapshot&select=id&limit=1`)) as { id: string }[];
        out.push({ brandId: r.id, name: r.name, url: r.url, prospectAt: r.prospect_at, snapshotId: audits[0]?.id ?? null });
      }
      return out;
    },

    async listFeedback(auditId, ownerId) {
      const rows = (await call(
        `finding_feedback?audit_id=eq.${encodeURIComponent(auditId)}&owner_id=eq.${encodeURIComponent(ownerId)}&select=*`,
      )) as Record<string, unknown>[];
      return rows.map((r) => ({
        id: r.id as string,
        ownerId: r.owner_id as string,
        brandId: r.brand_id as string,
        auditId: r.audit_id as string,
        findingId: r.finding_id as string,
        findingType: r.finding_type as FindingFeedback["findingType"],
        label: r.label as FindingFeedback["label"],
        potential: r.potential as boolean,
        verdict: r.verdict as FindingFeedback["verdict"],
        reason: (r.reason as FindingFeedback["reason"]) ?? null,
        note: (r.note as string) ?? null,
        modelId: (r.model_id as string) ?? null,
        promptId: (r.prompt_id as string) ?? null,
        promptVersion: (r.prompt_version as number) ?? null,
        analysisPromptVersion: (r.analysis_prompt_version as string) ?? null,
        createdAt: new Date(r.created_at as string).toISOString(),
      }));
    },
  };
}
