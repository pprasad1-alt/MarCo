import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DraftEditor } from "@/components/marco/draft-editor";
import { JourneySteps } from "@/components/marco/journey-steps";
import { AuditModeNote } from "@/components/marco/audit-mode-note";
import { track } from "@/lib/events";
import { getActionBundle } from "@/lib/store";
import { NoAccess } from "@/components/marco/no-access";
import { guardPage } from "@/lib/guard";

export const metadata: Metadata = { title: "Draft editor · MarCo", robots: { index: false, follow: false } };

export default async function DraftPage(props: PageProps<"/action/[id]/draft">) {
  const { id } = await props.params;
  const guard = await guardPage({ actionId: id }, "write", `/action/${id}/draft`);
  if (guard.denied) return <NoAccess signedIn={Boolean(guard.viewer.user)} />;
  const data = await getActionBundle(id);
  if (!data?.bundle.brand) notFound();
  const { action, issue, bundle, latestDraft } = data;
  // Only corrections have drafts; everything else goes back to its action card.
  if (action.outcome !== "correction" || !latestDraft) redirect(`/action/${id}`);
  const isMock = bundle.runs.some((r) => r.mode === "MOCK");
  await track("draft_generated", { userId: guard.viewer.user?.id, props: { mode: bundle.audit.mode ?? null } });

  return (
    <div className="space-y-6">
      <JourneySteps current="Fix" />
      <Link href={`/action/${id}`} className="inline-flex items-center gap-1 text-sm text-indigo-600 hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" /> Back to the action card
      </Link>
      <header className="space-y-2">
        <p className="text-sm font-medium text-indigo-600">Draft editor</p>
        <h1 className="text-3xl font-semibold tracking-tight text-balance">
          Draft for{" "}
          {action.draftDestination
            ? `your ${action.draftDestination.charAt(0).toLowerCase()}${action.draftDestination.slice(1)}`
            : action.destination}
        </h1>
        {action.draftDestination && action.draftDestination !== action.destination && (
          <p className="text-sm text-slate-500">Full recommendation: {action.destination}</p>
        )}
        <p className="text-slate-600">Fixes: {issue.observedIssue}</p>
        <AuditModeNote mode={bundle.audit.mode ?? (isMock ? "MOCK" : undefined)} brandName={bundle.brand!.name} />
      </header>
      <DraftEditor
        actionId={action.id}
        initialAction={action}
        initialDraft={latestDraft}
        facts={bundle.facts}
        brandName={bundle.brand!.name}
      />
    </div>
  );
}
