import { NextResponse } from "next/server";
import { FeedbackInput, recordFeedback } from "@/lib/feedback";
import { accountsOn } from "@/lib/accounts";
import { guardRoute } from "@/lib/guard";

/** "Is this finding right? Yes / No". Owners only (signed in, or the owner-token browser with accounts off). */
export async function POST(request: Request) {
  const parsed = FeedbackInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That request isn't valid." }, { status: 400 });
  const guard = await guardRoute(request, { auditId: parsed.data.auditId }, "write");
  if (!guard.ok) return guard.response;
  const actorId = guard.viewer.actorId;
  if (!actorId) {
    return accountsOn()
      ? NextResponse.json({ error: "Sign in to give feedback.", signIn: true }, { status: 401 })
      : NextResponse.json({ error: "Only the browser that started this snapshot can give feedback on it." }, { status: 403 });
  }
  const result = await recordFeedback(parsed.data, actorId);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, verdict: result.feedback.verdict, reason: result.feedback.reason });
}
