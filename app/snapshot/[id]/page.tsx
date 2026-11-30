import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { SnapshotProgress } from "@/components/marco/snapshot-progress";
import { liveQuestions } from "@/lib/live-progress";
import { JourneySteps } from "@/components/marco/journey-steps";
import { PageBand } from "@/components/marco/page-band";
import { Radar } from "lucide-react";
import { getSnapshotBundle } from "@/lib/store";
import { NoAccess } from "@/components/marco/no-access";
import { guardPage } from "@/lib/guard";

export const metadata: Metadata = { title: "Running your snapshot · MarCo", robots: { index: false, follow: false } };

export default async function SnapshotProgressPage(props: PageProps<"/snapshot/[id]">) {
  const { id } = await props.params;
  const guard = await guardPage({ auditId: id }, "read", `/snapshot/${id}`);
  if (guard.denied) return <NoAccess signedIn={Boolean(guard.viewer.user)} />;
  const bundle = await getSnapshotBundle(id);
  if (!bundle?.progress || !bundle.brand) notFound();
  if (bundle.progress.status === "done") redirect(`/snapshot/${id}/results`);

  const { auditId, step, index, totalQuestions, status, error, errorCode } = bundle.progress;
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageBand inner="max-w-2xl" icon={Radar} eyebrow={bundle.brand.name} title="Running your free snapshot" above={<JourneySteps current="Snapshot" />}>
        <p className="text-sm break-all text-slate-600">{bundle.brand.url}</p>
        <p className="text-slate-700">We ask one question at a time and save progress as we go. This usually takes under a minute.</p>
      </PageBand>
      <SnapshotProgress initial={{ auditId, step, index, totalQuestions, status, error, errorCode: errorCode ?? null, live: liveQuestions(bundle) }} />
    </div>
  );
}
