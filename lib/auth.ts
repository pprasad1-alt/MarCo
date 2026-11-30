/**
 * Who is signed in (server-side only).
 *
 * - Supabase Auth (email magic links) when NEXT_PUBLIC_SUPABASE_URL and
 *   NEXT_PUBLIC_SUPABASE_ANON_KEY are set. The session lives in Supabase's own
 *   httpOnly cookies; every check asks Supabase to confirm the user (getUser).
 * - Mock sign-in when Supabase Auth isn't set up, only in development and tests
 *   (or with MARCO_ALLOW_MOCK_SIGNIN=1). It is clearly labelled, sends no email,
 *   and is never available on a production site without that switch, because
 *   anyone could sign in as any email address with it.
 * - Otherwise, sign-in is off and pages that need an account say so.
 * - MARCO_ACCOUNTS=off (the default) turns sign-in off whatever is configured (lib/accounts.ts).
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { accountsOn } from "@/lib/accounts";

export type User = { id: string; email: string };
export type AuthKind = "supabase" | "mock" | "off";

type CookieItem = { name: string; value: string };
export type CookieSource = { getAll: () => CookieItem[]; setAll?: (items: { name: string; value: string; options?: Record<string, unknown> }[]) => void };

export const MOCK_SESSION_COOKIE = "marco_mock_session";

export function supabaseAuthConfig(): { url: string; anonKey: string } | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL)?.trim();
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)?.trim();
  return url && anonKey ? { url: url.replace(/\/rest\/v1\/?$/, ""), anonKey } : null;
}

export function authKind(): AuthKind {
  // MARCO_ACCOUNTS=off (the default): no sign-in at all; the owner-token browser owns its snapshots.
  if (!accountsOn()) return "off";
  if (supabaseAuthConfig()) return "supabase";
  if (process.env.NODE_ENV !== "production" || process.env.MARCO_ALLOW_MOCK_SIGNIN === "1") return "mock";
  return "off";
}

/** Admins (MARCO_ADMIN_EMAILS, comma-separated) skip MarCo's caps and free-account limits. */
export function isAdmin(user: User | null): boolean {
  if (!user) return false;
  const admins = (process.env.MARCO_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(user.email.toLowerCase());
}

// ---------------------------------------------------------------------------
// Supabase
// ---------------------------------------------------------------------------

/** A Supabase client that reads (and, where allowed, writes) the session cookies. */
export function supabaseServerClient(cookies: CookieSource) {
  const cfg = supabaseAuthConfig();
  if (!cfg) throw new Error("Supabase Auth isn't configured.");
  return createServerClient(cfg.url, cfg.anonKey, {
    cookies: {
      getAll: () => cookies.getAll(),
      setAll: (items) => {
        try {
          cookies.setAll?.(items);
        } catch {
          // Server components can't set cookies; the proxy refreshes the session instead.
        }
      },
    },
  });
}

// ---------------------------------------------------------------------------
// Mock sign-in (development and tests only)
// ---------------------------------------------------------------------------

function mockSecret(): string {
  return process.env.MARCO_OWNER_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "marco-mock-sign-in";
}

/** A stable user id (UUID format) for a mock email address. */
export function mockUserId(email: string): string {
  const h = createHash("sha256").update(`mock:${email.trim().toLowerCase()}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export function mockSessionValue(email: string): string {
  const payload = Buffer.from(JSON.stringify({ id: mockUserId(email), email: email.trim().toLowerCase() })).toString("base64url");
  const sig = createHmac("sha256", mockSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function readMockSession(value: string | undefined): User | null {
  if (!value) return null;
  const [payload, sig] = value.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", mockSecret()).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const u = JSON.parse(Buffer.from(payload, "base64url").toString()) as User;
    return u.id && u.email ? { id: u.id, email: u.email } : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// The current user
// ---------------------------------------------------------------------------

/** The signed-in user for these cookies, confirmed with Supabase (or the mock session), or null. */
export async function userFromCookies(cookies: CookieSource): Promise<User | null> {
  const kind = authKind();
  if (kind === "mock") return readMockSession(cookies.getAll().find((c) => c.name === MOCK_SESSION_COOKIE)?.value);
  if (kind === "off") return null;
  // No Supabase session cookie at all: no network call needed.
  if (!cookies.getAll().some((c) => c.name.startsWith("sb-"))) return null;
  try {
    const { data, error } = await supabaseServerClient(cookies).auth.getUser();
    if (error || !data.user?.email) return null;
    return { id: data.user.id, email: data.user.email };
  } catch {
    return null;
  }
}

/** Cookies from a route handler's request. */
export function requestCookies(request: Request): CookieSource {
  const header = request.headers.get("cookie") ?? "";
  const items = header
    .split(/;\s*/)
    .filter(Boolean)
    .map((c) => {
      const i = c.indexOf("=");
      return { name: c.slice(0, i), value: decodeURIComponent(c.slice(i + 1)) };
    });
  return { getAll: () => items };
}

export function userFromRequest(request: Request): Promise<User | null> {
  return userFromCookies(requestCookies(request));
}

/** For server components and pages. */
export async function currentUser(): Promise<User | null> {
  const { cookies } = await import("next/headers");
  const store = await cookies();
  return userFromCookies({
    getAll: () => store.getAll().map((c) => ({ name: c.name, value: c.value })),
    setAll: (items) => items.forEach((i) => store.set(i.name, i.value, i.options)),
  });
}

/** Where the magic link sends people back to. Only same-site paths are allowed. */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/account";
  return next;
}
