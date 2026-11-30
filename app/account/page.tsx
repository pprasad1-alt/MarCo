import type { Metadata } from "next";
import { UserRound } from "lucide-react";
import { PageBand } from "@/components/marco/page-band";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { DeleteAccountButton, RevokeLinkButton, SignOutButton } from "@/components/marco/account-actions";
import { LocalDate } from "@/components/marco/local-date";
import { currentViewer } from "@/lib/access";
import { accountsOn } from "@/lib/accounts";
import { remainingAllowances } from "@/lib/allowances";
import { companyHistory } from "@/lib/history";
import { linkStatus } from "@/lib/share";
import { readStore, storeBackend } from "@/lib/store";
import type { Allowance } from "@/lib/types";

export const metadata: Metadata = { title: "Your account · MarCo", robots: { index: false } };

const ALLOWANCE_LABELS: Record<Allowance, string> = {
  deepAudits: "Deep audits",
  drafts: "Corrective drafts",
  reaudits: "Re-audits",
};


export default async function AccountPage() {
  await connection();
  if (!accountsOn()) redirect("/");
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
      return { brand, history: companyHistory(data, brandId) };
    }),
  );
  const brandName = (id: string) => companies.find((c) => c.brand.id === id)?.brand.name ?? "A company";

  return (
    <div className="space-y-10">
      <PageBand icon={UserRound} eyebrow={user.email} title="Your account">
        <SignOutButton />
      </PageBand>

      <section className="space-y-3" aria-labelledby="usage">
        <h2 id="usage" className="text-2xl font-semibold tracking-tight sm:text-[28px]">
          Free account
        </h2>
        <p className="text-sm text-slate-500">
          {viewer.admin ? "You're an admin, so these limits don't apply to you." : "Live audits use these. Sample data (mock mode) doesn't count."}
        </p>
        <ul className="grid gap-3 sm:grid-cols-3">
          {allowances.map((a) => (
            <li key={a.kind} className="rounded-2xl border border-slate-200 bg-white shadow-sm p-4">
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
        <h2 id="companies" className="text-2xl font-semibold tracking-tight sm:text-[28px]">
          Your companies and history
        </h2>
        {companies.length === 0 ? (
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
            <p className="text-slate-600">No audits yet.</p>
            <Link href="/" className="font-medium text-indigo-600 hover:underline">
              Run a free snapshot
            </Link>
          </div>
        ) : (
          <ul className="space-y-4">
            {companies.map(({ brand, history }) => (
              <li key={brand.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white shadow-sm p-4 sm:p-6">
                <div>
                  <p className="font-semibold text-slate-900">{brand.name}</p>
                  <p className="text-sm break-all text-slate-500">{brand.url}</p>
                </div>
                <ol className="space-y-0 border-l pl-4 text-sm" aria-label={`History for ${brand.name}`}>
                  {history.map((h, n) => (
                    <li key={`${h.kind}-${h.href}-${n}`} className="relative py-2">
                      <span className="absolute top-3.5 -left-[21px] size-2.5 rounded-full border-2 border-white bg-slate-400 ring-1 ring-slate-300" aria-hidden="true" />
                      <span className="text-slate-500">
                        <LocalDate iso={h.at} />
                      </span>{" "}
                      <Link href={h.href} className="font-medium text-indigo-600 hover:underline">
                        {h.label}
                      </Link>
                      {h.detail && <span className="block text-slate-600">{h.detail}</span>}
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="shared">
        <h2 id="shared" className="text-2xl font-semibold tracking-tight sm:text-[28px]">
          Shared links
        </h2>
        {links.length === 0 ? (
          <p className="text-slate-600">You haven&apos;t shared any snapshots. Use “Share this snapshot” on a snapshot&apos;s results.</p>
        ) : (
          <ul className="divide-y rounded-2xl border border-slate-200 bg-white shadow-sm">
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

      <section className="space-y-3 rounded-2xl border border-red-200 bg-white shadow-sm p-6" aria-labelledby="delete">
        <h2 id="delete" className="text-2xl font-semibold tracking-tight sm:text-[28px]">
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
