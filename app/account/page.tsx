import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { DeleteAccountButton, RevokeLinkButton, SignOutButton } from "@/components/marco/account-actions";
import { LocalDate } from "@/components/marco/local-date";
import { currentViewer } from "@/lib/access";
import { remainingAllowances } from "@/lib/allowances";
import { linkStatus } from "@/lib/share";
import { readStore, storeBackend } from "@/lib/store";
import { FOCUS_AREA_LABELS, type Allowance } from "@/lib/types";

export const metadata: Metadata = { title: "Your account · MarCo", robots: { index: false } };

const ALLOWANCE_LABELS: Record<Allowance, string> = {
  deepAudits: "Deep audits",
  drafts: "Corrective drafts",
  reaudits: "Re-audits",
};

const AUDIT_LABELS = { snapshot: "Free snapshot", deep: "Deep audit", re_audit: "Re-audit" } as const;

export default async function AccountPage() {
  await connection();
  const viewer = await currentViewer();
  if (!viewer.user) redirect("/signin?next=/account");
  const user = viewer.user;
  const backend = storeBackend();

  const [allowances, links, brandIds] = await Promise.all([
    remainingAllowances(user.id),
    backend.listShareLinks(user.id),
    backend.brandIdsOwnedBy(user.id),
  ]);
  const companies = await Promise.all(
    brandIds.map(async (brandId) => {
      const data = await readStore({ brandId });
      const brand = data.brands.find((b) => b.id === brandId)!;
      const audits = data.audits
        .filter((a) => a.brandId === brandId)
        .map((a) => ({ ...a, status: data.progress.find((p) => p.auditId === a.id)?.status ?? "running" }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const actions = data.actions.map((a) => ({ id: a.id, status: a.status, issue: data.issues.find((i) => i.id === a.issueId) }));
      return { brand, audits, actions };
    }),
  );
  const brandName = (id: string) => companies.find((c) => c.brand.id === id)?.brand.name ?? "A company";

  return (
    <div className="space-y-10">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-3xl font-semibold tracking-tight">Your account</h1>
          <p className="text-slate-600">{user.email}</p>
        </div>
        <SignOutButton />
      </header>

      <section className="space-y-3" aria-labelledby="usage">
        <h2 id="usage" className="text-xl font-semibold tracking-tight">
          Free account
        </h2>
        <p className="text-sm text-slate-500">
          {viewer.admin ? "You're an admin, so these limits don't apply to you." : "Live audits use these. Sample data (mock mode) doesn't count."}
        </p>
        <ul className="grid gap-3 sm:grid-cols-3">
          {allowances.map((a) => (
            <li key={a.kind} className="rounded-xl border p-4">
              <p className="text-sm text-slate-600">{ALLOWANCE_LABELS[a.kind]}</p>
              <p className="font-mono text-2xl font-semibold text-slate-900">
                {Math.max(0, a.limit - a.used)} of {a.limit}
              </p>
              <p className="text-sm text-slate-500">left</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3" aria-labelledby="companies">
        <h2 id="companies" className="text-xl font-semibold tracking-tight">
          Your companies
        </h2>
        {companies.length === 0 ? (
          <div className="space-y-3 rounded-xl border p-6">
            <p className="text-slate-600">No audits yet.</p>
            <Link href="/" className="font-medium text-indigo-600 hover:underline">
              Run a free snapshot
            </Link>
          </div>
        ) : (
          <ul className="space-y-4">
            {companies.map(({ brand, audits, actions }) => (
              <li key={brand.id} className="space-y-3 rounded-xl border p-4 sm:p-6">
                <div>
                  <p className="font-semibold text-slate-900">{brand.name}</p>
                  <p className="text-sm break-all text-slate-500">{brand.url}</p>
                </div>
                <ul className="divide-y text-sm">
                  {audits.map((a) => (
                    <li key={a.id} className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between">
                      <span>
                        <Link href={a.type === "snapshot" ? `/snapshot/${a.id}/results` : `/audit/${a.id}/report`} className="font-medium text-indigo-600 hover:underline">
                          {AUDIT_LABELS[a.type]}
                          {a.focusArea ? `: ${FOCUS_AREA_LABELS[a.focusArea]}` : ""}
                        </Link>{" "}
                        <span className="text-slate-500">
                          · <LocalDate iso={a.createdAt} />
                        </span>
                      </span>
                      <span className="text-slate-600">{a.status === "done" ? "Finished" : a.status === "failed" ? "Stopped (open to retry)" : "In progress"}</span>
                    </li>
                  ))}
                </ul>
                {actions.some((a) => a.status !== "Draft") && (
                  <div className="space-y-1 text-sm">
                    <p className="font-medium text-slate-700">Corrections</p>
                    <ul className="space-y-1">
                      {actions
                        .filter((a) => a.status !== "Draft")
                        .map((a) => (
                          <li key={a.id}>
                            <Link href={`/action/${a.id}`} className="text-indigo-600 hover:underline">
                              {a.issue?.observedIssue ?? "Correction"}
                            </Link>{" "}
                            <span className="text-slate-500">· {a.status}</span>
                          </li>
                        ))}
                    </ul>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="shared">
        <h2 id="shared" className="text-xl font-semibold tracking-tight">
          Shared links
        </h2>
        {links.length === 0 ? (
          <p className="text-slate-600">You haven&apos;t shared any snapshots. Use “Share this snapshot” on a snapshot&apos;s results.</p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {links.map((l) => {
              const status = linkStatus(l);
              return (
                <li key={l.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-sm">
                    <span className="font-medium text-slate-900">{brandName(l.brandId)}</span>{" "}
                    <span className="text-slate-500">
                      · shared <LocalDate iso={l.createdAt} /> ·{" "}
                      {status === "active" ? (
                        <>
                          expires <LocalDate iso={l.expiresAt} />
                        </>
                      ) : status === "revoked" ? (
                        "turned off"
                      ) : (
                        "expired"
                      )}
                    </span>
                  </span>
                  {status === "active" && <RevokeLinkButton id={l.id} />}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-3 rounded-xl border border-red-200 p-6" aria-labelledby="delete">
        <h2 id="delete" className="text-xl font-semibold tracking-tight">
          Delete your account
        </h2>
        <p className="text-slate-600">
          Permanently deletes everything MarCo stores for you. See the{" "}
          <Link href="/privacy" className="text-indigo-600 hover:underline">
            privacy notice
          </Link>{" "}
          for what that includes.
        </p>
        <DeleteAccountButton />
      </section>
    </div>
  );
}
