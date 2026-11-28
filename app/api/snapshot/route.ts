import { NextResponse } from "next/server";
import { startSnapshot } from "@/lib/audit";
import { getMode } from "@/lib/mode";
import { COOKIE, minutesUntilAllowed, parseStarts, SNAPSHOT_LIMIT } from "@/lib/rate-limit";

// Live steps call Gemini and Tavily; allow up to a minute (Vercel limit).
export const maxDuration = 60;

/** Starts a free snapshot. Body: { url: string }. Live snapshots: 3 per hour per browser. */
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

  const live = getMode().mode !== "MOCK";
  const now = Date.now();
  const cookie = request.headers
    .get("cookie")
    ?.split(/;\s*/)
    .find((c) => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  const starts = live ? parseStarts(decodeURIComponent(cookie ?? ""), now) : [];
  const wait = live ? minutesUntilAllowed(starts, now) : 0;
  if (wait > 0) {
    return NextResponse.json(
      {
        error: `You've run ${SNAPSHOT_LIMIT} live snapshots in the last hour. Please try again in about ${wait} minute${wait === 1 ? "" : "s"}, or open the sample report.`,
      },
      { status: 429 },
    );
  }

  const result = await startSnapshot(url);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  const res = NextResponse.json({ auditId: result.auditId }, { status: 201 });
  if (live) {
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
