import { NextResponse, connection } from "next/server";
import { BROWSER_TOKEN_COOKIE, BROWSER_TOKEN_MAX_AGE, hashToken, newToken, viewerFromRequest } from "@/lib/access";
import { startSnapshot } from "@/lib/audit";
import { resolveMode } from "@/lib/mode";
import { MOCK_FIXTURE } from "@/lib/mock";
import { readCookie } from "@/lib/owner";

/**
 * "Try the full flow with this sample": a private copy of the FlowOps sample (mock data)
 * that belongs to this account or browser, so the visitor can confirm facts, run a deep
 * audit and work on a correction without touching the shared sample.
 */
export async function GET(request: Request) {
  await connection();
  const viewer = await viewerFromRequest(request);
  const existing = readCookie(request, BROWSER_TOKEN_COOKIE);
  const token = existing ?? newToken();
  const started = await startSnapshot(
    MOCK_FIXTURE.brand.url,
    resolveMode({}),
    viewer.user ? { ownerId: viewer.user.id } : { ownerTokenHash: hashToken(token) },
  );
  if (!started.ok) return NextResponse.redirect(new URL("/", request.url), 303);
  const res = NextResponse.redirect(new URL(`/snapshot/${started.auditId}`, request.url), 303);
  if (!viewer.user && !existing) {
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
