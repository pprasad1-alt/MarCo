/**
 * Spending caps for live (non-mock) audits, so a busy day can't run up costs.
 *
 *  - Per browser: 3 live snapshots per hour (cookie; lib/rate-limit.ts).
 *  - Per IP address: 5 live snapshots per hour (MARCO_IP_HOURLY_LIMIT).
 *  - Across all users per day (UTC): 30 live snapshots (MARCO_DAILY_LIVE_LIMIT)
 *    and 10 live deep audits or re-audits (MARCO_DAILY_DEEP_LIMIT).
 *
 * Counts are kept in Supabase (marco_counters, updated atomically by the
 * marco_hit function) or, locally, in a JSON file. IP addresses are never
 * stored: only a keyed fingerprint that can't be turned back into the address.
 * Mock runs and the owner pass (lib/owner.ts) are never limited.
 */
import { createHmac } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { log } from "@/lib/log";

export type LiveKind = "snapshot" | "deep";

function intFromEnv(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

export function limits() {
  return {
    perIpPerHour: intFromEnv("MARCO_IP_HOURLY_LIMIT", 5),
    dailySnapshots: intFromEnv("MARCO_DAILY_LIVE_LIMIT", 30),
    dailyDeep: intFromEnv("MARCO_DAILY_DEEP_LIMIT", 10),
  };
}

// ---------------------------------------------------------------------------
// Counter storage
// ---------------------------------------------------------------------------

export interface CounterStore {
  /** Adds one to `key` if it is below `limit`. Returns false (and adds nothing) at the limit. */
  hit(key: string, limit: number, expiresAt: Date): Promise<boolean>;
  /** Takes one back (used when a later cap blocked the run). */
  refund(key: string): Promise<void>;
}

type CounterFile = Record<string, { count: number; expiresAt: string }>;

function counterFilePath(): string {
  if (process.env.MARCO_DATA_DIR) return path.join(process.env.MARCO_DATA_DIR, "marco-counters.json");
  const dir = process.env.VERCEL ? "/tmp/marco" : path.join(process.cwd(), ".data");
  return path.join(dir, "marco-counters.json");
}

let fileQueue: Promise<unknown> = Promise.resolve();

/** Local development and tests: one JSON file, one change at a time. */
export const fileCounters: CounterStore = {
  hit(key, limit, expiresAt) {
    return withFile((data) => {
      const now = Date.now();
      for (const [k, v] of Object.entries(data)) if (new Date(v.expiresAt).getTime() < now) delete data[k];
      const current = data[key]?.count ?? 0;
      if (current >= limit) return false;
      data[key] = { count: current + 1, expiresAt: expiresAt.toISOString() };
      return true;
    });
  },
  refund(key) {
    return withFile((data) => {
      if (data[key]) data[key].count = Math.max(0, data[key].count - 1);
    });
  },
};

function withFile<T>(fn: (data: CounterFile) => T): Promise<T> {
  const run = fileQueue.then(async () => {
    const file = counterFilePath();
    const data: CounterFile = await fs
      .readFile(file, "utf8")
      .then((t) => JSON.parse(t) as CounterFile)
      .catch(() => ({}));
    const result = fn(data);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(data));
    return result;
  });
  fileQueue = run.catch(() => undefined);
  return run;
}

/** Supabase: the marco_hit / marco_refund functions (supabase/schema.sql) count atomically. */
export function supabaseCounters(baseUrl: string, secretKey: string, fetchImpl: typeof fetch = fetch): CounterStore {
  const rest = `${baseUrl.replace(/\/+$/, "").replace(/\/rest\/v1$/, "")}/rest/v1`;
  const headers = {
    apikey: secretKey,
    ...(secretKey.startsWith("eyJ") ? { Authorization: `Bearer ${secretKey}` } : {}),
    "Content-Type": "application/json",
  };
  async function rpc(fn: string, body: unknown): Promise<unknown> {
    const res = await fetchImpl(`${rest}/rpc/${fn}`, { method: "POST", headers, body: JSON.stringify(body), cache: "no-store" });
    const text = await res.text();
    if (!res.ok) throw new Error(`Counter ${fn} failed: HTTP ${res.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  }
  return {
    async hit(key, limit, expiresAt) {
      const count = await rpc("marco_hit", { p_key: key, p_limit: limit, p_expires_at: expiresAt.toISOString() });
      return typeof count === "number";
    },
    async refund(key) {
      await rpc("marco_refund", { p_key: key });
    },
  };
}

let supabase: CounterStore | null = null;

export function counterStore(): CounterStore {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (url && key) return (supabase ??= supabaseCounters(url, key));
  return fileCounters;
}

// ---------------------------------------------------------------------------
// Checking the caps
// ---------------------------------------------------------------------------

/** A keyed fingerprint of an IP address: the same IP gives the same value, but it can't be reversed. */
export function ipFingerprint(ip: string): string {
  const secret = process.env.MARCO_IP_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY || "marco-local";
  return createHmac("sha256", secret).update(ip.trim().toLowerCase()).digest("hex").slice(0, 24);
}

/** The caller's IP from Vercel's headers, or null (e.g. local development). */
export function clientIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || null;
}

export type CapResult =
  | { ok: true; refund: () => Promise<void> }
  | { ok: false; reason: "ip" | "daily"; message: string };

const startOfHour = (d: Date) => new Date(Math.floor(d.getTime() / 3_600_000) * 3_600_000);
const startOfUtcDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/**
 * Counts one live run against the caps, or explains which cap was reached.
 * If the counters can't be reached (e.g. the database table isn't set up yet),
 * the run is allowed and the problem is logged, so MarCo keeps working.
 */
export async function claimLiveRun(
  kind: LiveKind,
  ip: string | null,
  { now = new Date(), store = counterStore() }: { now?: Date; store?: CounterStore } = {},
): Promise<CapResult> {
  const cfg = limits();
  const taken: string[] = [];
  const refund = async () => {
    await Promise.all(taken.map((k) => store.refund(k).catch(() => undefined)));
  };
  try {
    if (kind === "snapshot" && ip) {
      const hour = startOfHour(now);
      const key = `ip:${ipFingerprint(ip)}:${hour.toISOString().slice(0, 13)}`;
      if (!(await store.hit(key, cfg.perIpPerHour, new Date(hour.getTime() + 3_600_000)))) {
        return {
          ok: false,
          reason: "ip",
          message: `This network has run ${cfg.perIpPerHour} live snapshots this hour, the most MarCo allows while it's free. Please try again in the next hour, or look at the sample report in the meantime.`,
        };
      }
      taken.push(key);
    }
    const day = startOfUtcDay(now);
    const dailyLimit = kind === "snapshot" ? cfg.dailySnapshots : cfg.dailyDeep;
    const dayKey = `day:${kind}:${day.toISOString().slice(0, 10)}`;
    if (!(await store.hit(dayKey, dailyLimit, new Date(day.getTime() + 2 * 86_400_000)))) {
      await refund();
      const what = kind === "snapshot" ? "live snapshots" : "live deep audits and re-audits";
      return {
        ok: false,
        reason: "daily",
        message: `MarCo has reached today's limit of ${dailyLimit} ${what} across all users. It resets at midnight UTC. In the meantime, you can look at the sample report.`,
      };
    }
    taken.push(dayKey);
    return { ok: true, refund };
  } catch (err) {
    log.error({ event: "caps_unavailable", kind, message: (err as Error).message });
    await refund();
    return { ok: true, refund: async () => undefined };
  }
}
