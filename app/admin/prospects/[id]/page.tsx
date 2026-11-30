import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ProspectDraft } from "@/components/marco/admin-prospects";
import { LocalDate } from "@/components/marco/local-date";
import { SummaryBox } from "@/components/marco/summary-box";
import { requireAdminPage } from "@/lib/guard";
import { buildSnapshotResults } from "@/lib/results";
import { getSnapshotBundle } from "@/lib/store";
import { buildSummary } from "@/lib/summary";

export const metadata: Metadata = { title: "Prospect report · MarCo admin", robots: { index: false } };

export default async function ProspectPage(props: PageProps<"/admin/prospects/[id]">) {
  await connection();
  await requireAdminPage(`/admin/prospects/${(await props.params).id}`);
  const { id } = await props.params;
  const bundle = await getSnapshotBundle(id);
  if (!bundle?.brand?.prospectAt) notFound();
  const done = bundle.progress?.status === "done";
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <Link href="/admin/prospects" className="text-sm text-indigo-600 hover:underline">
          ← Prospect reports
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">{bundle.brand.name}</h1>
        <p className="text-sm text-slate-500">
          Prospect report · <LocalDate iso={bundle.brand.prospectAt} /> · <span className="break-all">{bundle.brand.url}</span>
        </p>
      </header>
      {done ? (
        <>
          <SummaryBox summary={{ ...buildSummary(buildSnapshotResults(bundle), { assistant: "Gemini", confirmed: false }), startHereId: null }} />
          <p className="text-sm">
            <Link href={`/snapshot/${id}/results`} className="text-indigo-600 hover:underline">
              See the full results
            </Link>
          </p>
          <ProspectDraft auditId={id} />
        </>
      ) : (
        <p className="rounded-2xl border border-slate-200 bg-white shadow-sm p-6 text-slate-600">
          The snapshot isn&apos;t finished yet.{" "}
          <Link href={`/snapshot/${id}`} className="text-indigo-600 hover:underline">
            See its progress
          </Link>
          .
        </p>
      )}
    </div>
  );
}
