import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ProspectForm } from "@/components/marco/admin-prospects";
import { LocalDate } from "@/components/marco/local-date";
import { currentViewer } from "@/lib/access";
import { storeBackend } from "@/lib/store";

export const metadata: Metadata = { title: "Prospect reports · MarCo admin", robots: { index: false } };

export default async function ProspectsPage() {
  await connection();
  if (!(await currentViewer()).admin) notFound();
  const prospects = await storeBackend().listProspects();
  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <Link href="/admin" className="text-sm text-indigo-600 hover:underline">
          ← Admin
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">Prospect reports</h1>
        <p className="text-slate-600">
          Run a snapshot for a company you&apos;d like to reach, then get a private share link and an editable email draft.
          MarCo never sends anything.
        </p>
      </header>
      <ProspectForm />
      {prospects.length === 0 ? (
        <p className="text-slate-600">No prospect reports yet.</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {prospects.map((p) => (
            <li key={p.brandId} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:justify-between">
              <span>
                <span className="font-medium text-slate-900">{p.name}</span> <span className="text-sm break-all text-slate-500">{p.url}</span>
                <span className="block text-sm text-slate-500">
                  Prospect report · <LocalDate iso={p.prospectAt} />
                </span>
              </span>
              {p.snapshotId && (
                <Link href={`/admin/prospects/${p.snapshotId}`} className="text-sm font-medium text-indigo-600 hover:underline">
                  Open
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
