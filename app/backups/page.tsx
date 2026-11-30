import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { LocalDate } from "@/components/marco/local-date";
import { cookies } from "next/headers";
import { NoAccess } from "@/components/marco/no-access";
import { redirect } from "next/navigation";
import { currentViewer } from "@/lib/access";
import { accountsOn } from "@/lib/accounts";
import { isOwnerCookie, OWNER_COOKIE } from "@/lib/owner";
import { listBackups } from "@/lib/store";
import { FOCUS_AREA_LABELS, type FocusArea } from "@/lib/types";

export const metadata: Metadata = { title: "Demo backups · MarCo", robots: { index: false, follow: false } };

export default async function BackupsPage() {
  await connection();
  const viewer = await currentViewer();
  const pass = (await cookies()).get(OWNER_COOKIE)?.value;
  if (!viewer.admin && !isOwnerCookie(pass)) {
    // Accounts off: unlock with the admin key, then come back here.
    if (!accountsOn()) redirect("/admin/unlock?next=/backups");
    return <NoAccess signedIn={Boolean(viewer.user)} />;
  }
  const backups = await listBackups();
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Demo backups</h1>
        <p className="text-slate-600">
          Saved real audits, for replaying if a live service fails during a demo. Each one is labelled “Saved result
          from [date]” when opened.
        </p>
      </header>
      {backups.length === 0 ? (
        <p className="rounded-xl border p-6 text-slate-600">
          No backups yet. Open a finished audit with <code>?debug=1</code> at the end of its address and choose “Save as
          demo backup”.
        </p>
      ) : (
        <ul className="space-y-3">
          {backups.map((b) => (
            <li key={b.auditId} className="rounded-xl border p-4">
              <Link
                href={b.type === "snapshot" ? `/snapshot/${b.auditId}/results` : `/audit/${b.auditId}/report`}
                className="font-medium text-indigo-600 hover:underline"
              >
                {b.brandName}:{" "}
                {b.type === "snapshot" ? "free snapshot" : `${b.type === "deep" ? "deep audit" : "re-audit"} of ${FOCUS_AREA_LABELS[b.focusArea as FocusArea] ?? ""}`}
              </Link>
              <p className="text-sm text-slate-500">
                Saved result from <LocalDate iso={b.createdAt} withTime /> · {b.url}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
