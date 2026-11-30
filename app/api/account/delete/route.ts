import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { authKind, MOCK_SESSION_COOKIE, requestCookies, supabaseAuthConfig, supabaseServerClient, userFromRequest } from "@/lib/auth";
import { accountsOn } from "@/lib/accounts";
import { errorKind, log } from "@/lib/log";
import { storeBackend } from "@/lib/store";

/**
 * "Delete my account and data": every company, audit, fact, finding, draft and share link
 * the account owns, its usage record, and the login itself. Body: { confirm: "DELETE" }.
 */
export async function POST(request: Request) {
  if (!accountsOn()) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const user = await userFromRequest(request);
  if (!user) return NextResponse.json({ error: "Sign in to continue.", signIn: true }, { status: 401 });
  const parsed = z.object({ confirm: z.literal("DELETE") }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Type DELETE to confirm." }, { status: 400 });

  const deleted = await storeBackend().deleteUserData(user.id);

  if (authKind() === "supabase") {
    const url = supabaseAuthConfig()!.url;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!serviceKey) {
      log.error({ event: "account_delete_incomplete", route: "account_delete", kind: "no_service_key" });
      return NextResponse.json({ error: "Your data was deleted, but your login couldn't be removed. Please contact us." }, { status: 500 });
    }
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) {
      log.error({ event: "account_delete_incomplete", route: "account_delete", kind: errorKind(error), message: error.message });
      return NextResponse.json({ error: "Your data was deleted, but your login couldn't be removed. Please try again." }, { status: 500 });
    }
  }

  const res = NextResponse.json({ ok: true, companiesDeleted: deleted });
  res.cookies.delete(MOCK_SESSION_COOKIE);
  if (authKind() === "supabase") {
    const supabase = supabaseServerClient({
      getAll: requestCookies(request).getAll,
      setAll: (items) => items.forEach((c) => res.cookies.set(c.name, c.value, c.options)),
    });
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  }
  log.info({ event: "account_deleted", route: "account_delete" });
  return res;
}
