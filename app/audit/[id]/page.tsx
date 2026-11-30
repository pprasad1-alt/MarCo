import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { SnapshotProgress } from "@/components/marco/snapshot-progress";
import { liveQuestions } from "@/lib/live-progress";
import { getSnapshotBundle } from "@/lib/store";
import { JourneySteps } from "@/components/marco/journey-steps";
import { PageBand } from "@/components/marco/page-band";
import { Radar } from "lucide-react";
import { FOCUS_AREA_LABELS } from "@/lib/types";
import { NoAccess } from "@/components/marco/no-access";
import { guardPage } from "@/lib/guard";

export const metadata: Metadata = { title: "Running your deep audit · MarCo", robots: { index: false, follow: false } };

export default async function AuditProgressPage(props: PageProps<"/audit/[id]">) {
  const { id } = await props.params;
  const guard = await guardPage({ auditId: id }, "write", `/audit/${id}`);
  if (guard.denied) return <NoAccess signedIn={Boolean(guard.viewer.user)} />;
  const bundle = await getSnapshotBundle(id);
  if (!bundle?.progress || !bundle.brand) notFound();
  if (bundle.audit.type === "snapshot") redirect(`/snapshot/${id}`);
  if (bundle.progress.status === "done") redirect(`/audit/${id}/report`);

  const { auditId, step, index, totalQuestions, status, error, errorCode } = bundle.progress;
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageBand
        inner="max-w-2xl"
        icon={Radar}
        eyebrow={`${bundle.brand.name} · ${bundle.audit.focusArea ? FOCUS_AREA_LABELS[bundle.audit.focusArea] : ""}`}
        title={bundle.audit.type === "re_audit" ? "Running your re-audit" : "Running your deep audit"}
        above={<JourneySteps current={bundle.audit.type === "re_audit" ? "Re-audit" : "Deep audit"} />}
      >
        <p className="text-slate-700">
          Each question is asked 3 separate times, with a fresh answer every time. We save progress as we go.
        </p>
      </PageBand>
      <SnapshotProgress auditType={bundle.audit.type} initial={{ auditId, step, index, totalQuestions, status, error, errorCode: errorCode ?? null, live: liveQuestions(bundle) }} />
    </div>
  );
}
