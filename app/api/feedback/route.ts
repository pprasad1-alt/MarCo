import { NextResponse } from "next/server";
import { FeedbackInput, recordFeedback } from "@/lib/feedback";
import { guardRoute } from "@/lib/guard";

/** "Is this finding right? Yes / No". Signed-in owners only. */
export async function POST(request: Request) {
  const parsed = FeedbackInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That request isn't valid." }, { status: 400 });
  const guard = await guardRoute(request, { auditId: parsed.data.auditId }, "write");
  if (!guard.ok) return guard.response;
  if (!guard.viewer.user) return NextResponse.json({ error: "Sign in to give feedback.", signIn: true }, { status: 401 });
  const result = await recordFeedback(parsed.data, guard.viewer.user.id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, verdict: result.feedback.verdict, reason: result.feedback.reason });
}
