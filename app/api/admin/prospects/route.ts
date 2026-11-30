import { NextResponse } from "next/server";
import { z } from "zod";
import { BROWSER_TOKEN_COOKIE, BROWSER_TOKEN_MAX_AGE, hashToken, newToken, viewerFromRequest } from "@/lib/access";
import { requestCookies } from "@/lib/auth";
import { startSnapshot } from "@/lib/audit";
import { getMode } from "@/lib/mode";
import { updateStore } from "@/lib/store";

/**
 * Starts a prospect report (admins only): a live snapshot owned by the admin (the account, or
 * with accounts off the admin browser's owner token), labelled with today's date.
 */
export async function POST(request: Request) {
  const viewer = await viewerFromRequest(request);
  if (!viewer.admin) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const existingToken = requestCookies(request).getAll().find((c) => c.name === BROWSER_TOKEN_COOKIE)?.value;
  const token = viewer.user ? null : (existingToken ?? newToken());
  const parsed = z.object({ url: z.string().min(1).max(2048) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter the company's website address." }, { status: 400 });
  const started = await startSnapshot(parsed.data.url, getMode(), viewer.user ? { ownerId: viewer.user.id } : { ownerTokenHash: hashToken(token!) });
  if (!started.ok) return NextResponse.json({ error: started.error }, { status: 400 });
  await updateStore({ brandId: started.brandId }, (data) => {
    const b = data.brands.find((x) => x.id === started.brandId);
    if (b) b.prospectAt = new Date().toISOString();
  });
  const res = NextResponse.json({ auditId: started.auditId }, { status: 201 });
  if (token && !existingToken) {
    res.cookies.set(BROWSER_TOKEN_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: BROWSER_TOKEN_MAX_AGE,
      path: "/",
    });
  }
  return res;
}
