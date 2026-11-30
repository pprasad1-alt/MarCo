/**
 * Database tests against a real Postgres (supabase/schema.sql + supabase/phase2.sql),
 * with Supabase's roles imitated by tests/sql/supabase-emulation.sql.
 *
 * Runs only when MARCO_PG_URL is set, e.g.
 *   MARCO_PG_URL="postgresql://postgres@localhost:5433/postgres?host=/tmp" npx vitest run tests/db.pg.test.ts
 * Each run creates (and drops) its own database.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runSnapshotToEnd, startDeepAudit, startSnapshot } from "@/lib/audit";
import { applyFactReview } from "@/lib/facts";
import { resolveMode } from "@/lib/mode";
import { readStore, updateStore, type StoreData } from "@/lib/store";

const PG = process.env.MARCO_PG_URL;
const MOCK = resolveMode({});
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

let dir: string;
let db: string;

function psql(sql: string, dbName = db): string {
  const url = new URL(PG!);
  url.pathname = `/${dbName}`;
  const file = path.join(dir, `q-${Math.random().toString(36).slice(2)}.sql`);
  writeFileSync(file, sql);
  return execFileSync("psql", [url.toString(), "-v", "ON_ERROR_STOP=1", "-qAt", "-f", file], { encoding: "utf8" }).trim();
}
function psqlFails(sql: string): string {
  try {
    psql(sql);
  } catch (err) {
    return String((err as { stderr?: string }).stderr ?? err);
  }
  throw new Error(`expected this SQL to fail: ${sql}`);
}
const json = (v: unknown) => `$json$${JSON.stringify(v)}$json$::jsonb`;
const asUser = (uid: string, sql: string) => `begin; set local role authenticated; set local request.jwt.claims = '{"sub":"${uid}"}'; ${sql}; commit;`;

/** One brand's slice of the data, as the old one-document-per-brand store kept it. */
function brandSlice(all: StoreData, brandId: string): StoreData {
  const audits = all.audits.filter((a) => a.brandId === brandId);
  const auditIds = new Set(audits.map((a) => a.id));
  const runs = all.auditRuns.filter((r) => auditIds.has(r.auditId));
  const runIds = new Set(runs.map((r) => r.id));
  const issues = all.issues.filter((i) => auditIds.has(i.auditId));
  const issueIds = new Set(issues.map((i) => i.id));
  const actions = all.actions.filter((a) => issueIds.has(a.issueId));
  const actionIds = new Set(actions.map((a) => a.id));
  const brand = all.brands.find((b) => b.id === brandId)!;
  return {
    brands: [brand],
    facts: all.facts.filter((f) => f.brandId === brandId),
    audits,
    auditRuns: runs,
    claims: all.claims.filter((c) => runIds.has(c.auditRunId)),
    gaps: all.gaps.filter((g) => runIds.has(g.auditRunId)),
    issues,
    actions,
    drafts: all.drafts.filter((d) => actionIds.has(d.actionId)),
    progress: all.progress.filter((p) => auditIds.has(p.auditId)),
    extractionCache: all.extractionCache[brand.url] ? { [brand.url]: all.extractionCache[brand.url] } : {},
  };
}

const load = (brandId: string) => JSON.parse(psql(`select public.marco_load('${brandId}')`)) as { version: number; data: StoreData };

describe.skipIf(!PG)("database (Postgres, Supabase roles imitated)", () => {
  let snapshot: StoreData;
  let brand1: string;
  let brand2: string;

  beforeAll(async () => {
    dir = mkdtempSync(path.join(os.tmpdir(), "marco-pg-"));
    process.env.MARCO_DATA_DIR = dir;
    db = `marco_t_${process.pid}_${Date.now()}`;
    psql(`create database ${db}`, "postgres");
    psql(execFileSync("cat", ["tests/sql/supabase-emulation.sql"], { encoding: "utf8" }));
    psql(execFileSync("cat", ["supabase/schema.sql"], { encoding: "utf8" }));

    // Real MarCo data (mock mode): a snapshot with reviewed facts and a deep audit, plus a second company.
    const s = await startSnapshot("https://flowops.com", MOCK);
    if (!s.ok) throw new Error(s.error);
    await runSnapshotToEnd(s.auditId, MOCK);
    await updateStore({ brandId: s.brandId }, (data) => {
      const facts = data.facts.filter((f) => f.brandId === s.brandId);
      const applied = applyFactReview(facts, { decisions: facts.map((f) => ({ id: f.id, decision: "confirm" as const, value: f.value })) }, new Date().toISOString());
      if (!applied.ok) throw new Error(applied.error);
      data.facts = data.facts.filter((f) => f.brandId !== s.brandId).concat(applied.facts);
      data.brands.find((b) => b.id === s.brandId)!.factsReviewedAt = new Date().toISOString();
    });
    const d = await startDeepAudit(s.auditId, "pricing_plans", MOCK);
    if (!d.ok) throw new Error(d.error);
    await runSnapshotToEnd(d.auditId, MOCK);
    const s2 = await startSnapshot("https://other.example", MOCK);
    if (!s2.ok) throw new Error(s2.error);
    await runSnapshotToEnd(s2.auditId, MOCK);
    snapshot = await readStore({ brandId: "" });
    brand1 = s.brandId;
    brand2 = s2.brandId;

    // The old store: one JSON document per brand, plus the index (brand1 is the sample).
    for (const id of [brand1, brand2]) {
      psql(`insert into public.marco_brands (brand_id, data) values ('${id}', ${json(brandSlice(snapshot, id))})`);
    }
    psql(`insert into public.marco_index (key, brand_id) values ('sample', '${brand1}')`);
    // Phase 2: creates the tables and migrates the two brands.
    psql(execFileSync("cat", ["supabase/phase2.sql"], { encoding: "utf8" }));
    psql(execFileSync("cat", ["supabase/phase3.sql"], { encoding: "utf8" }));
    psql(execFileSync("cat", ["supabase/phase4.sql"], { encoding: "utf8" }));
  }, 120_000);

  afterAll(() => {
    if (db) psql(`drop database if exists ${db} with (force)`, "postgres");
    rmSync(dir, { recursive: true, force: true });
  });

  it("migrates existing data exactly, keeping the order of every list", () => {
    for (const id of [brand1, brand2]) {
      const loaded = load(id);
      const expected = brandSlice(snapshot, id);
      const vis = id === brand1 ? "public" : "private"; // the sample becomes public, read-only
      expected.brands = expected.brands.map((b) => ({ ...b, visibility: vis }));
      expect(loaded.data).toEqual(expected);
      expect(loaded.version).toBe(1);
    }
    expect(psql(`select value from public.settings where key = 'sample_brand_id'`)).toBe(brand1);
    expect(Number(psql(`select count(*) from public.audit_runs where brand_id = '${brand1}'`))).toBe(5 + 15);
    // Running the migration again changes nothing.
    expect(psql(`select public.marco_migrate_v1()`)).toBe("0");
  });

  it("saves only if nobody else saved first (version check), and removes deleted records", () => {
    const { version, data } = load(brand2);
    expect(psql(`select public.marco_save('${brand2}', ${version + 5}, ${json(data)})`)).toBe(""); // stale: null
    const fewer = { ...data, claims: data.claims.slice(1) };
    expect(psql(`select public.marco_save('${brand2}', ${version}, ${json(fewer)})`)).toBe(String(version + 1));
    expect(load(brand2).data.claims).toEqual(data.claims.slice(1));
    // A new brand needs expected version 0, once.
    const fresh = { ...data, brands: [{ ...data.brands[0], id: "brand-new" }], facts: [], audits: [], auditRuns: [], claims: [], gaps: [], progress: [], extractionCache: {} };
    expect(psql(`select public.marco_save('brand-new', 0, ${json(fresh)})`)).toBe("1");
    expect(psql(`select public.marco_save('brand-new', 0, ${json(fresh)})`)).toBe("");
  });

  it("a record can't be moved to another brand by a save", () => {
    const one = load(brand1).data;
    const two = load(brand2);
    const stolen = { ...two.data, facts: [...two.data.facts, { ...one.facts[0] }] };
    psql(`select public.marco_save('${brand2}', ${two.version}, ${json(stolen)})`);
    expect(psql(`select brand_id from public.facts where id = '${one.facts[0].id}'`)).toBe(brand1);
  });

  describe("row-level security", () => {
    beforeAll(() => {
      // brand1 belongs to user A, brand2 to user B.
      for (const [id, owner] of [
        [brand1, A],
        [brand2, B],
      ]) {
        const { version, data } = load(id);
        data.brands[0] = { ...data.brands[0], ownerId: owner };
        psql(`select public.marco_save('${id}', ${version}, ${json(data)})`);
      }
    });

    it("signed-in users read only their own rows, in every table", () => {
      for (const table of ["brands", "facts", "audits", "audit_runs", "claims", "gaps", "issues", "actions", "drafts", "audit_progress", "extraction_cache"]) {
        const seen = psql(asUser(A, `select coalesce(string_agg(distinct brand_id, ','), '') from public.${table}`.replace("distinct brand_id", table === "brands" ? "distinct id" : "distinct brand_id")));
        expect(seen, table).toBe(brand1);
        const forB = psql(asUser(B, `select count(*) from public.${table} where ${table === "brands" ? "id" : "brand_id"} = '${brand1}'`));
        expect(forB, table).toBe("0");
      }
    });

    it("the anon key can't read any table", () => {
      for (const table of ["brands", "facts", "audits", "audit_runs", "drafts", "share_links", "account_usage", "events", "settings", "marco_brands", "marco_counters"]) {
        expect(psqlFails(`begin; set local role anon; select count(*) from public.${table}; commit;`), table).toMatch(/permission denied/);
      }
    });

    it("signed-in users can't write directly or call MarCo's database functions", () => {
      expect(psqlFails(asUser(A, `update public.brands set name = 'x' where id = '${brand1}'`))).toMatch(/permission denied/);
      expect(psqlFails(asUser(A, `insert into public.facts (id, brand_id, fact_type, data) values ('x', '${brand1}', 'other', '{}')`))).toMatch(/permission denied/);
      expect(psqlFails(asUser(A, `delete from public.drafts`))).toMatch(/permission denied/);
      expect(psqlFails(asUser(B, `select public.marco_load('${brand1}')`))).toMatch(/permission denied/);
      expect(psqlFails(asUser(A, `select public.marco_delete_user_data('${B}')`))).toMatch(/permission denied/);
      expect(psqlFails(`begin; set local role anon; select public.marco_hit('k', 5, now()); commit;`)).toMatch(/permission denied/);
    });
  });

  it("free-account allowances stop at the limit, atomically", () => {
    expect(psql(`select public.marco_use('${A}', 'deep_audits', 1)`)).toBe("1");
    expect(psql(`select public.marco_use('${A}', 'deep_audits', 1)`)).toBe("");
    psql(`select public.marco_unuse('${A}', 'deep_audits')`);
    expect(psql(`select public.marco_use('${A}', 'deep_audits', 1)`)).toBe("1");
    expect(psql(`select public.marco_use('${A}', 'drafts', 1)`)).toBe("1");
    expect(psqlFails(`select public.marco_use('${A}', 'owner_id', 1)`)).toMatch(/unknown allowance/);
  });

  it("finding feedback: owners read only their own; one answer per finding", () => {
    const row = (id: string, owner: string, brand: string, verdict: string) =>
      `insert into public.finding_feedback (id, owner_id, brand_id, audit_id, finding_id, finding_type, label, potential, verdict)
       values ('${id}', '${owner}', '${brand}', 'a', 'claim-1', 'finding', 'inaccurate', false, '${verdict}')`;
    psql(row("fa", A, brand1, "no"));
    psql(row("fb", B, brand2, "yes"));
    expect(psqlFails(row("fa2", A, brand1, "yes"))).toMatch(/duplicate key/);
    expect(psql(asUser(A, "select string_agg(id, ',') from public.finding_feedback"))).toBe("fa");
    expect(psqlFails(`begin; set local role anon; select count(*) from public.finding_feedback; commit;`)).toMatch(/permission denied/);
    expect(psqlFails(asUser(A, `update public.finding_feedback set verdict = 'yes'`))).toMatch(/permission denied/);
  });

  it("the waitlist is private to MarCo's server, and one entry per email and plan", () => {
    psql(`insert into public.waitlist (email, plan, price_seen, user_id) values ('a@x.com', 'starter', 49, '${B}')`);
    expect(psqlFails(`insert into public.waitlist (email, plan, price_seen) values ('a@x.com', 'starter', 79)`)).toMatch(/duplicate key/);
    expect(psqlFails(`begin; set local role anon; select count(*) from public.waitlist; commit;`)).toMatch(/permission denied/);
    expect(psqlFails(asUser(B, "select count(*) from public.waitlist"))).toMatch(/permission denied/);
  });

  it("deleting an account's data removes everything it owns, and nothing else", () => {
    psql(`insert into public.share_links (id, brand_id, audit_id, owner_id, expires_at) values ('h1', '${brand2}', 'a', '${B}', now() + interval '30 days')`);
    expect(psql(`select public.marco_delete_user_data('${B}')`)).toBe("1");
    expect(psql(`select count(*) from public.waitlist where user_id = '${B}'`)).toBe("0");
    for (const table of ["brands", "facts", "audits", "audit_runs", "claims", "gaps", "audit_progress", "share_links", "finding_feedback"]) {
      expect(psql(`select count(*) from public.${table} where owner_id = '${B}'`), table).toBe("0");
    }
    expect(Number(psql(`select count(*) from public.audit_runs where owner_id = '${A}'`))).toBeGreaterThan(0);
  });
});
