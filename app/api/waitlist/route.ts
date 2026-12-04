import { NextResponse } from "next/server";
import { z } from "zod";
import { userFromRequest } from "@/lib/auth";
import { track } from "@/lib/events";
import { readCookie } from "@/lib/owner";
import { assignPrice, PRICE_COOKIE, priceFor } from "@/lib/pricing";
import { storeBackend } from "@/lib/store";

const Body = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
  plan: z.enum(["starter", "growth"]),
});

/** "Join the waitlist". The email goes only into the waitlist; the event records the plan and price. */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Enter a valid email address." }, { status: 400 });
  const { price, pinned } = assignPrice(readCookie(request, PRICE_COOKIE));
  const priceSeen = priceFor(parsed.data.plan, price);
  const user = await userFromRequest(request);
  const joined = await storeBackend().joinWaitlist({
    email: parsed.data.email,
    plan: parsed.data.plan,
    priceSeen,
    userId: user?.id ?? null,
    createdAt: new Date().toISOString(),
  });
  if (joined) await track("waitlist_joined", { userId: user?.id ?? null, props: { plan: parsed.data.plan, price: priceSeen, starterPrice: price, ...(pinned ? { pinned } : {}) } });
  return NextResponse.json({ ok: true, alreadyJoined: !joined });
}
