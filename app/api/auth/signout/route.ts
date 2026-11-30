import { NextResponse } from "next/server";
import { authKind, MOCK_SESSION_COOKIE, requestCookies, supabaseServerClient } from "@/lib/auth";

/** Signs out of this browser. */
export async function POST(request: Request) {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(MOCK_SESSION_COOKIE);
  if (authKind() === "supabase") {
    const supabase = supabaseServerClient({
      getAll: requestCookies(request).getAll,
      setAll: (items) => items.forEach((c) => res.cookies.set(c.name, c.value, c.options)),
    });
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  }
  return res;
}
