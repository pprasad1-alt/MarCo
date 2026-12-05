import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { FocusPicker } from "@/components/marco/focus-picker";
import { getMode } from "@/lib/mode";
import { MOCK_DEEP_AREAS } from "@/lib/mock";
import { buildSnapshotResults } from "@/lib/results";
import { getSnapshotBundle } from "@/lib/store";
import { JourneySteps } from "@/components/marco/journey-steps";
import { PageBand } from "@/components/marco/page-band";
import { Target } from "lucide-react";
import { deepQuestionsFor } from "@/lib/audit";
import { FOCUS_AREAS, type AuditQuestion } from "@/lib/types";
import { NoAccess } from "@/components/marco/no-access";
import { guardPage } from "@/lib/guard";

export const metadata: Metadata = { title: "Choose a focus area · MarCo", robots: { index: false, follow: false } };

export default async function FocusPage(props: PageProps<"/snapshot/[id]/focus">) {
  await connection();
  const { id } = await props.params;
  const guard = await guardPage({ auditId: id }, "write", `/snapshot/${id}/focus`);
  if (guard.denied) return <NoAccess signedIn={Boolean(guard.viewer.user)} />;
  const bundle = await getSnapshotBundle(id);
  if (!bundle?.brand || bundle.audit.type !== "snapshot") notFound();
  if (bundle.progress?.status !== "done") redirect(`/snapshot/${id}`);
  if (!bundle.brand.factsReviewedAt) redirect(`/snapshot/${id}/facts`);

  const isMock = (bundle.audit.mode ?? getMode().mode) === "MOCK";
  const findings = buildSnapshotResults(bundle).answers.flatMap((a) => a.findings.filter((f) => f.kind !== "accurate"));
  const base = FOCUS_AREAS.map((area) => {
    const available = !isMock || MOCK_DEEP_AREAS.includes(area);
    const inArea = findings.filter((f) => f.focusArea === area);
    let questions: AuditQuestion[] = [];
    try {
      questions = deepQuestionsFor(bundle.brand!, bundle.facts, area);
    } catch {
      questions = []; // e.g. the category names the company; the customer can fix it on Confirm facts
    }
    return {
      area,
      questions,
      findings: inArea.length,
      // High priority: buyer relevance x business impact of 6 or more (e.g. a wrong price, or not being named).
      highPriority: inArea.filter((f) => f.priority && f.priority.relevance * f.priority.impact >= 6).length,
      available: available && questions.length > 0,
      unavailableReason: !available
        ? "Not in the sample data. Available once Gemini is connected."
        : questions.length === 0
          ? "We couldn't write questions for this area without naming you. Check your category and competitors on Confirm facts."
          : undefined,
    };
  });
  const best = [...base]
    .filter((o) => o.available && o.highPriority > 0)
    .sort((a, b) => b.highPriority - a.highPriority || b.findings - a.findings)[0];
  const options = base.map((o) => ({ ...o, recommended: o.area === best?.area }));

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <PageBand inner="max-w-2xl" icon={Target} eyebrow={bundle.brand.name} title="Choose a focus area" above={<JourneySteps current="Deep audit" />}>
        <p className="text-slate-700">
          A deep audit looks closely at one area: 5 buyer questions, each asked 3 separate times so one unusual answer
          doesn&apos;t mislead you. Pick the area that matters most to your buyers right now.
        </p>
        <p className="text-sm text-slate-600">
          <Link href={`/snapshot/${id}/facts`} className="text-indigo-700 hover:underline">
            Review your facts again
          </Link>
        </p>
      </PageBand>
      <FocusPicker snapshotId={id} options={options} brandName={bundle.brand.name} coverageHref={`/audit/${id}/coverage`} />
    </div>
  );
}
