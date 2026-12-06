"use client";

import { useState } from "react";
import { Check, ChevronDown, CircleAlert, CircleCheck, Copy, Download } from "lucide-react";
import { FactSource } from "@/components/marco/finding-card";
import { InfoTip } from "@/components/marco/info-tip";
import { Button } from "@/components/ui/button";
import { DRAFT_FORMATS, FORMAT_HINTS, FORMAT_LABELS, type DraftFormat } from "@/lib/draft-formats";
import type { SampleDraft } from "@/lib/sample-actions";
import { SAMPLE_DRAFT_LABEL } from "@/lib/sample-labels";
import { cn } from "@/lib/utils";

type FactRef = { id: string; value: string; sourceUrl: string | null };

/**
 * Read-only draft on a sample action card, with format tabs (Page section, FAQ answer, Listing
 * correction request) and a Copy button. Each format was written ahead of time from the same facts;
 * switching only changes which one is shown. Nothing can be approved or published. Claim checks show
 * each sentence with the fact text and its source (never a fact code).
 */
export function SampleDraftSwitch({ cardId, drafts, facts }: { cardId: string; drafts: SampleDraft[]; facts: FactRef[] }) {
  const [format, setFormat] = useState<DraftFormat>("page_section");
  const [copied, setCopied] = useState(false);
  const draft = drafts.find((d) => d.format === format) ?? drafts[0];
  async function copy() {
    try {
      await navigator.clipboard.writeText(draft.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        {SAMPLE_DRAFT_LABEL}{" "}
        <InfoTip label="Which lines are checked">
          Greetings, the question line, the quoted AI words, “Source:” lines and the sign-off aren&apos;t claims, so they aren&apos;t checked.
        </InfoTip>
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Correction format" className="inline-flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 print:hidden">
          {DRAFT_FORMATS.filter((f) => drafts.some((d) => d.format === f)).map((f) => {
            const selected = f === format;
            return (
              <button
                key={f}
                type="button"
                aria-pressed={selected}
                aria-controls={`${cardId}-draft`}
                title={FORMAT_HINTS[f]}
                onClick={() => setFormat(f)}
                className={cn(
                  "min-h-9 rounded-md px-3 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  selected ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:text-slate-900",
                )}
              >
                {FORMAT_LABELS[f]}
              </button>
            );
          })}
        </div>
        <Button type="button" variant="outline" size="sm" onClick={copy} className="print:hidden">
          {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>

      {/* On screen: the chosen format. In print: the chosen format only, to keep the PDF short. */}
      {drafts.map((d) => (
        <div
          key={d.format}
          id={d.format === draft.format ? `${cardId}-draft` : undefined}
          aria-live={d.format === draft.format ? "polite" : undefined}
          className={cn("space-y-3", d.format === draft.format ? "" : "hidden")}
        >
          <p className="text-sm font-medium text-slate-700">{FORMAT_LABELS[d.format]}</p>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-[15px] leading-relaxed whitespace-pre-line text-slate-900">{d.text}</div>
          <ClaimChecks checks={d.checks} facts={facts} />
        </div>
      ))}
    </div>
  );
}

function ClaimChecks({ checks, facts }: { checks: SampleDraft["checks"]; facts: FactRef[] }) {
  const allLinked = checks.length > 0 && checks.every((c) => c.supported);
  return (
    <details className="group/c text-sm">
      <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-1.5 font-medium text-slate-700 [&::-webkit-details-marker]:hidden">
        {allLinked ? (
          <CircleCheck className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
        ) : (
          <CircleAlert className="size-4 shrink-0 text-rose-600" aria-hidden="true" />
        )}
        {allLinked ? "All claims linked to facts" : `${checks.filter((c) => c.supported).length} of ${checks.length} claims linked to facts`}
        <ChevronDown className="size-4 text-slate-500 transition-transform group-open/c:rotate-180 print:hidden" aria-hidden="true" />
      </summary>
      <ul className="mt-2 space-y-2">
        {checks.map((c, i) => {
          const fact = facts.find((f) => f.id === c.factId);
          return (
            <li key={i} className="flex items-start gap-2 text-slate-700">
              {c.supported ? (
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
              ) : (
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-rose-600" aria-hidden="true" />
              )}
              <span className="space-y-0.5">
                <span className="block">“{c.claimText}”</span>
                <span className="block text-slate-600">{fact ? <FactSource fact={fact} /> : "Not linked to a fact."}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </details>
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
