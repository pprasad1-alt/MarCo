import { NextResponse } from "next/server";
import { z } from "zod";
import { viewerFromRequest } from "@/lib/access";
import { startSnapshot } from "@/lib/audit";
import { getMode } from "@/lib/mode";
import { updateStore } from "@/lib/store";

/** Starts a prospect report (admins only): a live snapshot owned by the admin, labelled with today's date. */
export async function POST(request: Request) {
  const viewer = await viewerFromRequest(request);
  if (!viewer.admin || !viewer.user) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const parsed = z.object({ url: z.string().min(1).max(2048) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter the company's website address." }, { status: 400 });
  const started = await startSnapshot(parsed.data.url, getMode(), { ownerId: viewer.user.id });
  if (!started.ok) return NextResponse.json({ error: started.error }, { status: 400 });
  await updateStore({ brandId: started.brandId }, (data) => {
    const b = data.brands.find((x) => x.id === started.brandId);
    if (b) b.prospectAt = new Date().toISOString();
  });
  return NextResponse.json({ auditId: started.auditId }, { status: 201 });
}
