import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Info, Link2Off } from "lucide-react";
import { AnswerPreviews } from "@/components/marco/answer-previews";
import { SHARE_GATED_MESSAGE } from "@/lib/gating";
import { AuditModeNote } from "@/components/marco/audit-mode-note";
import { FindingCard } from "@/components/marco/finding-card";
import { LocalDate } from "@/components/marco/local-date";
import { Logo } from "@/components/marco/logo";
import { SampleNote } from "@/components/marco/sample-note";
import { Scorecard } from "@/components/marco/scorecard";
import { Button } from "@/components/ui/button";
import { SummaryBox } from "@/components/marco/summary-box";
import { openSharedSnapshot } from "@/lib/share";
import { buildSummary } from "@/lib/summary";

export const metadata: Metadata = { title: "Shared snapshot · MarCo", robots: { index: false, follow: false } };

const UNAVAILABLE: Record<"not_found" | "revoked" | "expired", string> = {
  not_found: "This share link doesn't exist. Check that you copied the whole address.",
  revoked: "The person who shared this snapshot has turned the link off.",
  expired: "This share link has expired. Share links last 30 days.",
};

export default async function SharedSnapshotPage(props: PageProps<"/s/[token]">) {
  await connection();
  const { token } = await props.params;
  const view = await openSharedSnapshot(token);

  if (!view.ok) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <h1 className="flex items-center gap-2 text-3xl font-semibold tracking-tight">
          <Link2Off className="size-6 text-slate-500" aria-hidden="true" />
          This link isn&apos;t available
        </h1>
        <p className="text-slate-600">{UNAVAILABLE[view.reason]}</p>
        <Button asChild>
          <Link href="/">Run your own free snapshot</Link>
        </Button>
      </div>
    );
  }

  const { bundle, results } = view;
  const brand = bundle.brand!;
  const isMock = bundle.runs.some((r) => r.mode === "MOCK");

  return (
    <div className="space-y-12">
      <header className="space-y-3">
        <p className="text-sm font-medium text-indigo-600">Shared snapshot</p>
        <h1 className="text-3xl font-semibold tracking-tight">How AI describes {brand.name}</h1>
        <p className="text-sm text-slate-500">
          Based on {bundle.runs.length} AI answers · <LocalDate iso={bundle.audit.createdAt} />
        </p>
        {isMock ? (
          <SampleNote>Sample results for {brand.name}, a fictional company. No real audit was run.</SampleNote>
        ) : (
          <AuditModeNote mode={bundle.audit.mode} brandName={brand.name} />
        )}
        <p className="flex items-start gap-2 text-sm text-slate-600">
          <Info className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden="true" />
          These findings are potential: they compare AI answers with facts as published on {brand.name}&apos;s own website.
          A missing mention is a gap, not an error.
        </p>
      </header>

      <SummaryBox summary={buildSummary(results, { assistant: "Gemini", confirmed: false })} />

      <section className="space-y-4" aria-labelledby="scorecard">
        <h2 id="scorecard" className="text-xl font-semibold tracking-tight">
          Scorecard
        </h2>
        <Scorecard metrics={results.scorecard} competitors={results.competitors} />
      </section>

      <section className="space-y-4" aria-labelledby="top-findings">
        <h2 id="top-findings" className="text-xl font-semibold tracking-tight">
          Top potential findings
        </h2>
        {results.topFindings.length > 0 ? (
          <div className="grid gap-4">
            {results.topFindings.map((f) => (
              <FindingCard key={f.id} finding={f} />
            ))}
          </div>
        ) : (
          <p className="rounded-xl border p-6 text-slate-600">No potential issues showed up in this sample of answers.</p>
        )}
      </section>

      {/* Share links always show the gated version: questions with short previews, no claim checks. */}
      <AnswerPreviews answers={results.answers} message={SHARE_GATED_MESSAGE} />

      <section className="space-y-4 rounded-xl border bg-slate-50 p-6">
        <div className="flex items-center gap-3">
          <Logo />
          <span className="text-sm text-slate-500">Made with MarCo</span>
        </div>
        <p className="text-slate-600">
          See how AI assistants describe your company, what they get wrong or leave out, and what to fix first.
        </p>
        <Button asChild size="lg">
          <Link href="/">Run your own free snapshot</Link>
        </Button>
      </section>
    </div>
  );
}
