import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

/**
 * Keeps the Supabase sign-in session fresh: refreshes the access token when it
 * expires and writes the new cookies. Does nothing when Supabase Auth isn't set up.
 */
export async function proxy(request: NextRequest) {
  // MARCO_ACCOUNTS=off (the default): no sign-in, so no session to refresh and no sign-in links to finish.
  if ((process.env.MARCO_ACCOUNTS ?? "").trim().toLowerCase() !== "on") return NextResponse.next();
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL)?.trim();
  const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)?.trim();
  if (!url || !key) return NextResponse.next();

  // A sign-in link that landed on the wrong page (Supabase falls back to the Site URL when the
  // requested return address isn't on its allow list): finish the sign-in at /auth/callback.
  const stray = strayAuthRedirect(request);
  if (stray) return NextResponse.redirect(stray);

  if (!request.cookies.getAll().some((c) => c.name.startsWith("sb-"))) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url.replace(/\/rest\/v1\/?$/, ""), key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (items) => {
        items.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        items.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  await supabase.auth.getUser().catch(() => undefined);
  return response;
}

/** Where to send a sign-in link that arrived at a page other than /auth/callback, or null. */
export function strayAuthRedirect(request: NextRequest): URL | null {
  const { pathname, searchParams, origin } = request.nextUrl;
  if (pathname.startsWith("/auth/") || pathname.startsWith("/api/")) return null;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const next = pathname === "/" ? "/account" : pathname;
  if (code || tokenHash) {
    const to = new URL("/auth/callback", origin);
    if (code) to.searchParams.set("code", code);
    if (tokenHash) to.searchParams.set("token_hash", tokenHash);
    to.searchParams.set("next", next);
    return to;
  }
  // Supabase reports an expired or used link with error_code (e.g. otp_expired).
  if (searchParams.get("error_code") && pathname !== "/signin") {
    const to = new URL("/signin", origin);
    to.searchParams.set("error", "link");
    return to;
  }
  return null;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|brand/|samples/|icon.png|apple-icon.png|favicon.ico).*)"],
};
