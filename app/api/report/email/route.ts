import { NextResponse } from "next/server";
import { z } from "zod";
import { accountsOn } from "@/lib/accounts";
import { emailConfig, EMAILS_PER_DAY, reportEmail, sendEmail } from "@/lib/email";
import { guardRoute } from "@/lib/guard";
import { counterStore } from "@/lib/limits";
import { errorKind, log } from "@/lib/log";
import { buildSnapshotResults } from "@/lib/results";
import { getSnapshotBundle } from "@/lib/store";

/** "Email me this report": to the signed-in owner only, with consent, at most 5 a day. */
export async function POST(request: Request) {
  // Needs an account's email address, so it's off when accounts are off.
  if (!emailConfig() || !accountsOn()) return NextResponse.json({ error: "Email isn't set up on this site." }, { status: 503 });
  const parsed = z.object({ auditId: z.string().min(1).max(100), consent: z.literal(true) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Tick the box to agree to receive this email." }, { status: 400 });
  const guard = await guardRoute(request, { auditId: parsed.data.auditId }, "write");
  if (!guard.ok) return guard.response;
  const user = guard.viewer.user;
  if (!user) return NextResponse.json({ error: "Sign in to email yourself the report.", signIn: true }, { status: 401 });
  const bundle = await getSnapshotBundle(parsed.data.auditId);
  if (!bundle?.brand || bundle.audit.type !== "snapshot" || bundle.progress?.status !== "done") {
    return NextResponse.json({ error: "Only a finished snapshot can be emailed." }, { status: 400 });
  }
  const day = new Date().toISOString().slice(0, 10);
  const allowed = await counterStore()
    .hit(`email:${user.id}:${day}`, EMAILS_PER_DAY, new Date(Date.parse(`${day}T00:00:00Z`) + 2 * 86_400_000))
    .catch(() => true);
  if (!allowed) return NextResponse.json({ error: `You can email yourself up to ${EMAILS_PER_DAY} reports a day. Please try again tomorrow.` }, { status: 429 });

  const message = reportEmail({
    brandName: bundle.brand.name,
    results: buildSnapshotResults(bundle),
    resultsUrl: new URL(`/snapshot/${bundle.audit.id}/results`, request.url).toString(),
    ranAt: bundle.audit.createdAt,
    confirmed: Boolean(bundle.brand.factsReviewedAt),
  });
  try {
    await sendEmail(user.email, message);
  } catch (err) {
    log.error({ event: "report_email_failed", route: "report_email", kind: errorKind(err), message: (err as Error).message });
    return NextResponse.json({ error: "We couldn't send the email just now. Please try again." }, { status: 502 });
  }
  return NextResponse.json({ ok: true, sentTo: user.email });
}
