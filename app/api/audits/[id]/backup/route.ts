import { NextResponse } from "next/server";
import { storeBackend, updateStore } from "@/lib/store";

/** Saves a finished audit as a demo backup (offered only with ?debug=1). */
export async function POST(_request: Request, ctx: RouteContext<"/api/audits/[id]/backup">) {
  const { id } = await ctx.params;
  const result = await updateStore({ auditId: id }, (data) => {
    const audit = data.audits.find((a) => a.id === id);
    if (!audit) return { ok: false as const, error: "We couldn't find that audit.", status: 404 };
    if (data.progress.find((p) => p.auditId === id)?.status !== "done") {
      return { ok: false as const, error: "Only a finished audit can be saved as a backup.", status: 400 };
    }
    audit.savedAsBackupAt = audit.savedAsBackupAt ?? new Date().toISOString();
    return { ok: true as const, brandId: audit.brandId };
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  await storeBackend().markBackup(result.brandId, id);
  return NextResponse.json({ ok: true });
}
