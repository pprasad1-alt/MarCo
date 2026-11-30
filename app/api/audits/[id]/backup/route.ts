import { NextResponse } from "next/server";
import { viewerFromRequest } from "@/lib/access";
import { isOwner } from "@/lib/owner";
import { storeBackend, updateStore } from "@/lib/store";

/**
 * Saves a finished audit as a demo backup (offered only with ?debug=1). Admins and the
 * owner pass only. The company becomes public and read-only, so the backup can be shown.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/audits/[id]/backup">) {
  const { id } = await ctx.params;
  if (!(await viewerFromRequest(request)).admin && !isOwner(request)) {
    return NextResponse.json({ error: "Only an admin can save demo backups." }, { status: 403 });
  }
  const result = await updateStore({ auditId: id }, (data) => {
    const audit = data.audits.find((a) => a.id === id);
    if (!audit) return { ok: false as const, error: "We couldn't find that audit.", status: 404 };
    if (data.progress.find((p) => p.auditId === id)?.status !== "done") {
      return { ok: false as const, error: "Only a finished audit can be saved as a backup.", status: 400 };
    }
    audit.savedAsBackupAt = audit.savedAsBackupAt ?? new Date().toISOString();
    const brand = data.brands.find((b) => b.id === audit.brandId);
    if (brand) brand.visibility = "public";
    return { ok: true as const, brandId: audit.brandId };
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  await storeBackend().markBackup(result.brandId, id);
  return NextResponse.json({ ok: true });
}
