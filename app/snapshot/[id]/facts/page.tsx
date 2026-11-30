import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FactReview } from "@/components/marco/fact-review";
import { JourneySteps } from "@/components/marco/journey-steps";
import { getSnapshotBundle } from "@/lib/store";
import { NoAccess } from "@/components/marco/no-access";
import { guardPage } from "@/lib/guard";

export const metadata: Metadata = { title: "Confirm your facts · MarCo" };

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
      <JourneySteps current="Confirm facts" />
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight">Confirm your facts</h1>
        <p className="text-slate-600">
          These are the facts MarCo read on your website. Confirm the ones that are right, fix any that are worded
          badly, and reject anything wrong. MarCo only calls an AI answer <em>inaccurate</em> when it contradicts a fact
          you confirmed.
        </p>
      </header>
      {bundle.audit.questions && (
        <section className="space-y-3 rounded-xl border p-4 sm:p-5" aria-labelledby="snapshot-questions">
          <h2 id="snapshot-questions" className="font-semibold text-slate-900">
            The questions we asked in your snapshot
          </h2>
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
        </section>
      )}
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
