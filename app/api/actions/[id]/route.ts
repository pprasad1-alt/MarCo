import { NextResponse } from "next/server";
import { ActionOp, applyActionOp } from "@/lib/actions";
import { spendFreeAllowance } from "@/lib/allowances";
import { guardRoute } from "@/lib/guard";
import { readStore, updateStore } from "@/lib/store";
import { track } from "@/lib/events";

/** Draft lifecycle: save, approve, export, or mark as published (customer only). */
export async function POST(request: Request, ctx: RouteContext<"/api/actions/[id]">) {
  const { id } = await ctx.params;
  const guard = await guardRoute(request, { actionId: id }, "write");
  if (!guard.ok) return guard.response;
  const parsed = ActionOp.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "That request isn't valid." }, { status: 400 });
  }

  // Working on a draft (save, approve, export) uses the free draft allowance once per correction.
  const data = await readStore({ actionId: id });
  const action = data.actions.find((a) => a.id === id);
  const issue = action && data.issues.find((i) => i.id === action.issueId);
  const audit = issue && data.audits.find((a) => a.id === issue.auditId);
  const counts = parsed.data.op !== "publish" && action && !action.draftCounted;
  const allowance = counts ? await spendFreeAllowance(guard.viewer, "drafts", Boolean(audit?.mode && audit.mode !== "MOCK"), guard.brand.id) : null;
  if (allowance && !allowance.ok) return NextResponse.json({ error: allowance.message, limitReached: true }, { status: 403 });

  const result = await applyActionOp(id, parsed.data);
  if (!result.ok) {
    await allowance?.refund();
    return NextResponse.json({ error: result.error }, { status: result.status ?? 400 });
  }
  const opEvent = { approve: "draft_approved", export: "exported", publish: "marked_published" } as const;
  if (parsed.data.op === "approve" || parsed.data.op === "export" || parsed.data.op === "publish") {
    await track(opEvent[parsed.data.op], { userId: guard.viewer.user?.id, props: { mode: audit?.mode ?? null } });
  }
  if (counts) {
    await updateStore({ actionId: id }, (d) => {
      const a = d.actions.find((x) => x.id === id);
      if (a) a.draftCounted = true;
    });
  }
  return NextResponse.json(result);
}
