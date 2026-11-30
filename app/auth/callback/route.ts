import { NextResponse, type NextRequest } from "next/server";
import { BROWSER_TOKEN_COOKIE, claimBrowserBrands, hashToken } from "@/lib/access";
import { accountsOn } from "@/lib/accounts";
import { authKind, safeNextPath, supabaseServerClient } from "@/lib/auth";
import { track } from "@/lib/events";
import { errorKind, log } from "@/lib/log";

/**
 * Where the magic link lands. Confirms the link with Supabase, starts the session,
 * attaches this browser's earlier snapshots to the account, then continues to `next`.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  if (!accountsOn()) return NextResponse.redirect(new URL("/", url.origin));
  const next = safeNextPath(url.searchParams.get("next"));
  const fail = (reason: string) => NextResponse.redirect(new URL(`/signin?error=${reason}&next=${encodeURIComponent(next)}`, url.origin));
  if (authKind() !== "supabase") return fail("not_set_up");

  const res = NextResponse.redirect(new URL(next, url.origin));
  const supabase = supabaseServerClient({
    getAll: () => request.cookies.getAll().map((c) => ({ name: c.name, value: c.value })),
    setAll: (items) => items.forEach((c) => res.cookies.set(c.name, c.value, c.options)),
  });

  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const { data, error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash
      ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "email" })
      : { data: { user: null }, error: new Error("missing code") };
  if (error || !data.user?.email) {
    log.warn({ event: "signin_link_failed", route: "auth_callback", kind: errorKind(error), message: error?.message });
    return fail("link");
  }
  const token = request.cookies.get(BROWSER_TOKEN_COOKIE)?.value;
  await claimBrowserBrands({ id: data.user.id, email: data.user.email }, token ? hashToken(token) : null).catch((err) =>
    log.error({ event: "claim_failed", route: "auth_callback", kind: errorKind(err), message: (err as Error).message }),
  );
  // A new account (created in the last 15 minutes) counts as a signup; returning users don't.
  if (Date.now() - new Date(data.user.created_at).getTime() < 15 * 60_000) await track("signup", { userId: data.user.id });
  return res;
}
