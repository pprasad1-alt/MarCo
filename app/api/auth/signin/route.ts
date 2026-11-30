import { NextResponse } from "next/server";
import { z } from "zod";
import { BROWSER_TOKEN_COOKIE, claimBrowserBrands, hashToken } from "@/lib/access";
import { authKind, MOCK_SESSION_COOKIE, mockSessionValue, mockUserId, requestCookies, safeNextPath, supabaseServerClient } from "@/lib/auth";
import { track } from "@/lib/events";
import { errorKind, log } from "@/lib/log";

const Body = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
  next: z.string().max(500).optional(),
});

/**
 * Sends a magic sign-in link (Supabase), or signs in straight away with the
 * mock sign-in (development only). Body: { email, next }.
 */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Enter a valid email address." }, { status: 400 });
  const { email } = parsed.data;
  const next = safeNextPath(parsed.data.next);
  const kind = authKind();

  if (kind === "off") {
    return NextResponse.json({ error: "Sign-in isn't set up on this site yet." }, { status: 503 });
  }

  if (kind === "mock") {
    const res = NextResponse.json({ signedIn: true, next });
    res.cookies.set(MOCK_SESSION_COOKIE, mockSessionValue(email), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 30,
      path: "/",
    });
    const token = requestCookies(request).getAll().find((c) => c.name === BROWSER_TOKEN_COOKIE)?.value;
    await claimBrowserBrands({ id: mockUserId(email), email }, token ? hashToken(token) : null);
    await track("signup", { userId: mockUserId(email), props: { mock: true } });
    return res;
  }

  // Supabase: the PKCE verifier is kept in a cookie on this response, so the link must be opened in this browser.
  const pending: { name: string; value: string; options?: Record<string, unknown> }[] = [];
  const supabase = supabaseServerClient({ getAll: requestCookies(request).getAll, setAll: (items) => pending.push(...items) });
  const origin = new URL(request.url).origin;
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true, emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error) {
    log.warn({ event: "signin_email_failed", route: "signin", kind: errorKind(error), status: error.status, message: error.message });
    const limited = error.status === 429 || /rate limit/i.test(error.message);
    return NextResponse.json(
      {
        error: limited
          ? "Too many sign-in emails were sent recently. Please wait up to an hour before trying again; each new try can restart the wait."
          : "We couldn't send the sign-in email. Check the address and try again.",
      },
      { status: limited ? 429 : 400 },
    );
  }
  const res = NextResponse.json({ sent: true });
  for (const c of pending) res.cookies.set(c.name, c.value, c.options);
  return res;
}
