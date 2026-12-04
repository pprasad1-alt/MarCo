import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Presentation } from "lucide-react";
import { LocalDate } from "@/components/marco/local-date";
import { PageBand } from "@/components/marco/page-band";
import { currentViewer } from "@/lib/access";
import { listBackups } from "@/lib/store";
import { FOCUS_AREA_LABELS, type FocusArea } from "@/lib/types";

export const metadata: Metadata = { title: "Demo switchboard · MarCo", robots: { index: false, follow: false } };

const link = "font-medium text-indigo-600 underline underline-offset-2 hover:text-indigo-800";

/**
 * Demo switchboard (only with ?debug=1): saved backups and the Tally sample, so a demo can
 * switch instantly if a live service fails. Backups are public, read-only copies; their
 * action cards and drafts open for an unlocked admin.
 */
export default async function DemoPage(props: PageProps<"/demo">) {
  await connection();
  if ((await props.searchParams).debug !== "1") notFound();
  const viewer = await currentViewer();
  const backups = await listBackups();
  const snapshots = backups.filter((b) => b.type === "snapshot");
  const deep = backups.filter((b) => b.type !== "snapshot");

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <PageBand inner="max-w-2xl" icon={Presentation} eyebrow="Demo" title="Demo switchboard">
        <p className="text-slate-700">
          If a live run fails, open a saved result instead. Every saved result is labelled “Saved result from [date]”.
        </p>
      </PageBand>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Sample report</h2>
        <p className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <Link href="/sample/tally" className={link}>
            Tally: Gemini, ChatGPT and Claude
          </Link>{" "}
          <span className="text-sm text-slate-600">(collected by hand, always available)</span>
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Saved snapshots</h2>
        {snapshots.length === 0 ? (
          <Empty />
        ) : (
          <ul className="space-y-3">
            {snapshots.map((b) => (
              <li key={b.auditId} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <Link href={`/snapshot/${b.auditId}/results`} className={link}>
                  {b.brandName}: free snapshot
                </Link>
                <p className="text-sm text-slate-600">
                  Saved result from <LocalDate iso={b.createdAt} withTime /> · {b.url}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Saved deep audits</h2>
        {!viewer.admin && deep.some((b) => b.correctionIds.length > 0) && (
          <p className="text-sm text-slate-600">
            Action cards and drafts open after you{" "}
            <Link href="/admin/unlock?next=%2Fdemo%3Fdebug%3D1" className={link}>
              unlock admin
            </Link>
            .
          </p>
        )}
        {deep.length === 0 ? (
          <Empty />
        ) : (
          <ul className="space-y-3">
            {deep.map((b) => (
              <li key={b.auditId} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <Link href={`/audit/${b.auditId}/report`} className={link}>
                  {b.brandName}: {b.type === "deep" ? "deep audit" : "re-audit"} of{" "}
                  {FOCUS_AREA_LABELS[b.focusArea as FocusArea] ?? "a focus area"}
                </Link>
                <p className="text-sm text-slate-600">
                  Saved result from <LocalDate iso={b.createdAt} withTime /> · {b.url}
                </p>
                {b.correctionIds.length > 0 && (
                  <ul className="space-y-1 text-sm">
                    {b.correctionIds.map((actionId, i) => (
                      <li key={actionId}>
                        Correction {i + 1}:{" "}
                        <Link href={`/action/${actionId}`} className={link}>
                          action card
                        </Link>{" "}
                        ·{" "}
                        <Link href={`/action/${actionId}/draft`} className={link}>
                          draft
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Empty() {
  return (
    <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600 shadow-sm">
      None saved yet. Open a finished audit with <code>?debug=1</code> at the end of its address and choose “Save as
      demo backup”.
    </p>
  );
}
