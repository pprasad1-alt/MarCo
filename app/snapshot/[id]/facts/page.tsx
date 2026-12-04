import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { BrandVoiceForm } from "@/components/marco/brand-voice-form";
import { FactReview } from "@/components/marco/fact-review";
import { JourneySteps } from "@/components/marco/journey-steps";
import { PageBand } from "@/components/marco/page-band";
import { ListChecks } from "lucide-react";
import { getSnapshotBundle } from "@/lib/store";
import { NoAccess } from "@/components/marco/no-access";
import { guardPage } from "@/lib/guard";

export const metadata: Metadata = { title: "Confirm your facts · MarCo", robots: { index: false, follow: false } };

export default async function FactsPage(props: PageProps<"/snapshot/[id]/facts">) {
  const { id } = await props.params;
  const guard = await guardPage({ auditId: id }, "write", `/snapshot/${id}/facts`);
  if (guard.denied) return <NoAccess signedIn={Boolean(guard.viewer.user)} />;
  const { return: ret } = await props.searchParams;
  const returnTo = typeof ret === "string" && /^[0-9a-f-]{36}$/i.test(ret) ? `/audit/${ret}/report` : null;
  const bundle = await getSnapshotBundle(id);
  if (!bundle?.brand || bundle.audit.type !== "snapshot") notFound();
  if (bundle.progress?.status !== "done") redirect(`/snapshot/${id}`);

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <PageBand inner="max-w-2xl" icon={ListChecks} eyebrow={bundle.brand.name} title="Confirm your facts" above={<JourneySteps current="Confirm facts" />}>
        <p className="text-slate-700">
          These are the facts MarCo read on your website. Confirm the ones that are right, fix any that are worded
          badly, and reject anything wrong. MarCo only calls an AI answer <em>inaccurate</em> when it contradicts a fact
          you confirmed.
        </p>
      </PageBand>
      {bundle.audit.questions && (
        <details className="group space-y-3 rounded-2xl border border-slate-200 bg-white shadow-sm p-4 sm:p-5">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">
            The questions we asked in your snapshot ({bundle.audit.questions.length})
            <ChevronDown className="size-5 shrink-0 text-slate-500 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
            {bundle.audit.questions.map((q) => (
              <li key={q.promptId}>
                {q.text}{" "}
                <span className="text-slate-500">
                  ({q.type === "discovery" ? "doesn't name you" : "about your company"})
                </span>
              </li>
            ))}
          </ol>
          <p className="text-sm text-slate-500">
            Next, you&apos;ll choose a focus area and see the 5 questions the deep audit will ask, written from the facts
            you confirm here. You can edit them before it runs.
          </p>
        </details>
      )}
      {bundle.brand.visibility !== "public" && <BrandVoiceForm brandId={bundle.brand.id} initial={bundle.brand.brandVoice ?? null} />}
      <FactReview
        brandId={bundle.brand.id}
        snapshotId={id}
        facts={bundle.facts}
        returnTo={returnTo}
        profile={
          bundle.audit.mode && bundle.audit.mode !== "MOCK"
            ? {
                name: bundle.brand.name,
                category: bundle.brand.category,
                competitors: bundle.brand.competitors,
                buyer: bundle.brand.buyer,
                useCases: bundle.brand.useCases,
              }
            : undefined
        }
      />
    </div>
  );
}
