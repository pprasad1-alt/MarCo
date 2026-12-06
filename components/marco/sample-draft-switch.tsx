"use client";

import { useState } from "react";
import { CircleAlert, CircleCheck, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DRAFT_FORMATS, FORMAT_HINTS, FORMAT_LABELS, type DraftFormat } from "@/lib/draft-formats";
import type { SampleDraft } from "@/lib/sample-actions";
import { cn } from "@/lib/utils";

type FactRef = { id: string; value: string; sourceUrl: string | null };

/**
 * Read-only draft on a sample action card, with the format switch (Page section, FAQ answer,
 * Listing correction request). Each format was built ahead of time by the template writer from
 * the same facts; switching only changes which one is shown. Nothing can be approved or published.
 */
export function SampleDraftSwitch({ cardId, drafts, facts }: { cardId: string; drafts: SampleDraft[]; facts: FactRef[] }) {
  const [format, setFormat] = useState<DraftFormat>("page_section");
  const draft = drafts.find((d) => d.format === format) ?? drafts[0];
  const supported = draft.checks.filter((c) => c.supported).length;
  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-slate-700">Correction format</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {DRAFT_FORMATS.filter((f) => drafts.some((d) => d.format === f)).map((f) => {
            const selected = f === format;
            return (
              <button
                key={f}
                type="button"
                aria-pressed={selected}
                aria-controls={`${cardId}-draft`}
                onClick={() => setFormat(f)}
                className={cn(
                  "min-h-11 rounded-xl border p-3 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  selected ? "border-indigo-600 bg-indigo-50 text-slate-900 ring-1 ring-indigo-600" : "border-slate-200 bg-white text-slate-800 hover:border-indigo-300",
                )}
              >
                <span className="block font-semibold">{FORMAT_LABELS[f]}</span>
                <span className="mt-1 block text-slate-600">{FORMAT_HINTS[f]}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div id={`${cardId}-draft`} aria-live="polite" className="space-y-3">
        <p className="text-sm font-medium text-slate-700">Draft · {FORMAT_LABELS[draft.format]} · template, read-only</p>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-[15px] leading-relaxed whitespace-pre-line text-slate-900">{draft.text}</div>
        <div className="space-y-2">
          <p className="text-sm font-medium text-slate-700">
            Claim checks: {supported} of {draft.checks.length} sentences linked to a verified fact
          </p>
          <ul className="space-y-2">
            {draft.checks.map((c, i) => {
              const fact = facts.find((f) => f.id === c.factId);
              return (
                <li key={i} className="flex items-start gap-2 text-sm text-slate-700">
                  {c.supported ? (
                    <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <CircleAlert className="mt-0.5 size-4 shrink-0 text-rose-600" aria-hidden="true" />
                  )}
                  <span>
                    <span className="font-medium">{c.supported ? "Supported" : "Unsupported"}:</span> “{c.claimText}”
                    {fact?.sourceUrl && (
                      <>
                        {" "}
                        → fact {fact.id},{" "}
                        <a href={fact.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-indigo-700 underline">
                          {fact.sourceUrl.replace(/^https?:\/\//, "")}
                        </a>
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="text-sm text-slate-600">Greetings, the question line, the quoted AI words, “Source:” lines and the sign-off aren&apos;t claims, so they aren&apos;t checked.</p>
        </div>
      </div>
    </div>
  );
}

/** Downloads the cards and drafts as a Markdown file. Built in the browser; nothing is sent anywhere. */
export function SampleActionsExport({ fileName, markdown }: { fileName: string; markdown: string }) {
  function download() {
    const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <Button type="button" variant="outline" size="sm" onClick={download} className="print:hidden">
      <Download className="size-4" aria-hidden="true" />
      Export as Markdown
    </Button>
  );
}
