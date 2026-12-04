import { NextResponse } from "next/server";
import { userFromRequest } from "@/lib/auth";
import { track } from "@/lib/events";
import { readCookie } from "@/lib/owner";
import { assignPrice, PRICE_COOKIE } from "@/lib/pricing";

/** Records a pricing page view with the Starter price this browser sees (assigning one if new). */
export async function POST(request: Request) {
  const { price, isNew, pinned } = assignPrice(readCookie(request, PRICE_COOKIE));
  const user = await userFromRequest(request);
  await track("pricing_viewed", { userId: user?.id ?? null, props: { price, ...(pinned ? { pinned } : {}) } });
  const res = NextResponse.json({ price });
  if (isNew) {
    res.cookies.set(PRICE_COOKIE, String(price), {
      httpOnly: false, // the page reads it to show the same price on return visits
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 365,
      path: "/",
    });
  }
  return res;
}
