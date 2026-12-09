import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DraftEditor } from "@/components/marco/draft-editor";
import { JourneySteps } from "@/components/marco/journey-steps";
import { PageBand } from "@/components/marco/page-band";
import { MessageSquareQuote, PenLine } from "lucide-react";
import { AuditModeNote } from "@/components/marco/audit-mode-note";
import { BackupLabel } from "@/components/marco/backup-label";
import { track } from "@/lib/events";
import { getActionBundle } from "@/lib/store";
import { NoAccess } from "@/components/marco/no-access";
import { guardPage } from "@/lib/guard";
import { draftDestinationLabel, writeFirstDraft } from "@/lib/actions";

export const metadata: Metadata = { title: "Draft editor · MarCo", robots: { index: false, follow: false } };

export default async function DraftPage(props: PageProps<"/action/[id]/draft">) {
  const { id } = await props.params;
  const guard = await guardPage({ actionId: id }, "write", `/action/${id}/draft`);
  if (guard.denied) return <NoAccess signedIn={Boolean(guard.viewer.user)} />;
  const first = await getActionBundle(id);
  if (first && first.action.outcome === "correction" && first.latestDraft && !first.latestDraft.writtenBy && first.bundle.brand?.visibility !== "public") {
    // First look: write the draft from the confirmed facts (Gemini, or the template).
    await writeFirstDraft(id, { mode: first.bundle.audit.mode ?? "MOCK" });
  }
  const data = await getActionBundle(id);
  if (!data?.bundle.brand) notFound();
  const { action, issue, bundle, latestDraft } = data;
  // Only corrections have drafts; everything else goes back to its action card.
  if (action.outcome !== "correction" || !latestDraft) redirect(`/action/${id}`);
  const isMock = bundle.runs.some((r) => r.mode === "MOCK");
  await track("draft_generated", { userId: guard.viewer.user?.id, props: { mode: bundle.audit.mode ?? null } });

  return (
    <div className="space-y-6">
      <PageBand
        icon={PenLine}
        eyebrow="Draft editor"
        title={
          <>
            {latestDraft.format === "listing_request"
              ? "Draft listing correction request"
              : latestDraft.format === "faq"
                ? "Draft FAQ answer"
                : `Draft for ${draftDestinationLabel(action.draftDestination ?? action.destination)}`}
          </>
        }
        above={
          <>
            <JourneySteps current="Fix" />
            <Link href={`/action/${id}`} className="inline-flex items-center gap-1 text-sm text-indigo-700 hover:underline">
              <ArrowLeft className="size-4" aria-hidden="true" /> Back to the action card
            </Link>
          </>
        }
      >
        {action.draftDestination && action.draftDestination !== action.destination && (
          <p className="text-sm text-slate-600">Full recommendation: {action.destination}</p>
        )}
        <p className="text-slate-700">Fixes: {issue.observedIssue}</p>
        {latestDraft.brandVoiced && (
          <p className="flex items-center gap-1.5 text-sm text-slate-700">
            <MessageSquareQuote className="size-4 text-indigo-600" aria-hidden="true" />
            Written in your brand voice, using only facts you confirmed.
          </p>
        )}
        <AuditModeNote mode={bundle.audit.mode ?? (isMock ? "MOCK" : undefined)} brandName={bundle.brand!.name} />
        {bundle.audit.savedAsBackupAt && <BackupLabel ranAt={bundle.audit.createdAt} />}
      </PageBand>
      {/* Keyed by revision: Next keeps an earlier visit to this page alive, and a new revision (another
          format) must start the editor fresh rather than keep the old text. */}
      <DraftEditor
        key={latestDraft.id}
        actionId={action.id}
        initialAction={action}
        initialDraft={latestDraft}
        facts={bundle.facts}
        brandName={bundle.brand!.name}
      />
    </div>
  );
}
