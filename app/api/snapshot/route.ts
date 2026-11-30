import { NextResponse } from "next/server";
import { startSnapshot } from "@/lib/audit";
import { BROWSER_TOKEN_COOKIE, BROWSER_TOKEN_MAX_AGE, hashToken, newToken, viewerFromRequest } from "@/lib/access";
import { claimLiveRun, clientIp } from "@/lib/limits";
import { errorKind, log } from "@/lib/log";
import { getMode } from "@/lib/mode";
import { isOwner, readCookie } from "@/lib/owner";
import { COOKIE, minutesUntilAllowed, parseStarts, SNAPSHOT_LIMIT } from "@/lib/rate-limit";
import { validateUrl } from "@/lib/url";
import { track } from "@/lib/events";

// Live steps call Gemini and Tavily; allow up to a minute (Vercel limit).
export const maxDuration = 60;

/**
 * Starts a free snapshot. Body: { url: string }.
 * Live snapshots are capped: 3 per hour per browser, 5 per hour per network,
 * and a daily total across all users (lib/limits.ts). The owner pass is exempt.
 */
export async function POST(request: Request) {
  let url: unknown;
  try {
    ({ url } = await request.json());
  } catch {
    return NextResponse.json({ error: "Enter your company's website address." }, { status: 400 });
  }
  if (typeof url !== "string" || url.length > 2048) {
    return NextResponse.json({ error: "Enter your company's website address." }, { status: 400 });
  }
  // Check the address before counting anything against the caps.
  const checked = validateUrl(url);
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });

  const live = getMode().mode !== "MOCK";
  const viewer = await viewerFromRequest(request);
  const capped = live && !isOwner(request) && !viewer.admin;
  const now = Date.now();
  const starts = capped ? parseStarts(readCookie(request, COOKIE), now) : [];
  const wait = capped ? minutesUntilAllowed(starts, now) : 0;
  if (wait > 0) {
    return NextResponse.json(
      {
        error: `You've run ${SNAPSHOT_LIMIT} live snapshots in the last hour. Please try again in about ${wait} minute${wait === 1 ? "" : "s"}, or look at the sample report in the meantime.`,
        capReached: true,
      },
      { status: 429 },
    );
  }
  const cap = capped ? await claimLiveRun("snapshot", clientIp(request)) : null;
  if (cap && !cap.ok) {
    log.warn({ event: "cap_reached", route: "snapshot", kind: cap.reason });
    return NextResponse.json({ error: cap.message, capReached: true }, { status: 429 });
  }

  const existingToken = readCookie(request, BROWSER_TOKEN_COOKIE);
  const browserToken = existingToken ?? newToken();
  let result: Awaited<ReturnType<typeof startSnapshot>>;
  try {
    // Signed in: the account owns it. Otherwise this browser's private token does, until sign-in.
    result = await startSnapshot(checked.url, getMode(), viewer.user ? { ownerId: viewer.user.id } : { ownerTokenHash: hashToken(browserToken) });
  } catch (err) {
    await cap?.refund();
    log.error({ event: "snapshot_start_failed", route: "snapshot", kind: errorKind(err), message: (err as Error).message });
    return NextResponse.json({ error: "We couldn't start your snapshot. Please try again." }, { status: 500 });
  }
  if (!result.ok) {
    await cap?.refund();
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  await track("snapshot_started", { userId: viewer.user?.id, props: { mode: getMode().mode } });
  const res = NextResponse.json({ auditId: result.auditId }, { status: 201 });
  if (!viewer.user && !existingToken) {
    res.cookies.set(BROWSER_TOKEN_COOKIE, browserToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: BROWSER_TOKEN_MAX_AGE,
      path: "/",
    });
  }
  if (capped) {
    res.cookies.set(COOKIE, [...starts, now].join(","), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60,
      path: "/",
    });
  }
  return res;
}
