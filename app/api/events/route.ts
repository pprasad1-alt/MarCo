import { NextResponse } from "next/server";
import { z } from "zod";
import { userFromRequest } from "@/lib/auth";
import { track } from "@/lib/events";

/** Page views the server can't see by itself. Only these names are accepted. */
const Body = z.object({ name: z.enum(["landing_viewed"]) });

export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Unknown event." }, { status: 400 });
  const user = await userFromRequest(request);
  await track(parsed.data.name, { userId: user?.id ?? null });
  return NextResponse.json({ ok: true });
}
