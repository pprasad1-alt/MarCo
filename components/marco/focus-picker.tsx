"use client";

import { SectionHeading } from "@/components/marco/section-heading";
import { MessageCircleQuestion } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleAlert, Loader2, RotateCcw, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FOCUS_AREA_DESCRIPTIONS } from "@/lib/findings";
import { checkEditedQuestion } from "@/lib/prompts";
import { cn } from "@/lib/utils";
import { FOCUS_AREA_LABELS, type AuditQuestion, type FocusArea } from "@/lib/types";

type Option = {
  area: FocusArea;
  findings: number;
  /** Findings with buyer relevance x business impact of 6 or more. */
  highPriority: number;
  recommended: boolean;
  available: boolean;
  unavailableReason?: string;
  /** The 5 questions MarCo plans to ask for this area (editable). */
  questions: AuditQuestion[];
};

export function FocusPicker({ snapshotId, options, brandName, coverageHref }: { snapshotId: string; options: Option[]; brandName: string; coverageHref?: string }) {
  const router = useRouter();
  const firstAvailable =
    options.find((o) => o.recommended)?.area ??
    [...options].filter((o) => o.available).sort((a, b) => b.findings - a.findings)[0]?.area ??
    null;
  const [selected, setSelected] = useState<FocusArea | null>(firstAvailable);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [capReached, setCapReached] = useState(false);
  // The customer's wording, per focus area (starts as MarCo's suggestion).
  const [edits, setEdits] = useState<Partial<Record<FocusArea, string[]>>>({});
  const planned = options.find((o) => o.area === selected)?.questions ?? [];
  const texts = (selected && edits[selected]) || planned.map((q) => q.text);
  const problems = planned.map((q, i) => checkEditedQuestion({ type: q.type, text: texts[i] ?? "" }, brandName));
  const setText = (i: number, value: string) => {
    if (!selected) return;
    const next = [...texts];
    next[i] = value;
    setEdits((e) => ({ ...e, [selected]: next }));
  };

  async function start() {
    if (!selected) return setError("Choose a focus area.");
    if (problems.some(Boolean)) return setError("Fix the questions marked below first.");
    setError(null);
    setStarting(true);
    try {
      const res = await fetch("/api/audits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          snapshotId,
          focusArea: selected,
          questions: planned.map((q, i) => ({ promptId: q.promptId, text: texts[i] })),
        }),
      });
      const body = await res.json().catch(() => ({}));
      setCapReached(Boolean(body.capReached));
      if (!res.ok || !body.auditId) throw new Error(body.error ?? "We couldn't start the deep audit. Please try again.");
      router.push(`/audit/${body.auditId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't start the deep audit. Please try again.");
      setStarting(false);
    }
  }

  return (
    <div className="space-y-6">
      <fieldset className="space-y-3">
        <legend className="sr-only">Focus area</legend>
        {options.map((o) => (
          <label
            key={o.area}
            className={cn(
              "flex gap-3 rounded-2xl border border-slate-200 bg-white shadow-sm p-4 sm:p-5",
              o.available ? "cursor-pointer hover:bg-slate-50" : "cursor-not-allowed bg-slate-50 text-slate-500",
              selected === o.area && "border-indigo-600 ring-1 ring-indigo-600",
            )}
          >
            <input
              type="radio"
              name="focus"
              value={o.area}
              checked={selected === o.area}
              disabled={!o.available}
              onChange={() => setSelected(o.area)}
              className="mt-1 size-4 accent-indigo-600"
            />
            <span className="space-y-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className={cn("font-semibold", o.available ? "text-slate-900" : "text-slate-500")}>
                  {FOCUS_AREA_LABELS[o.area]}
                </span>
                {o.recommended && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-800">
                    <Star className="size-3" aria-hidden="true" /> Recommended
                  </span>
                )}
              </span>
              <span className={cn("block text-sm", o.available ? "text-slate-600" : "text-slate-500")}>
                {FOCUS_AREA_DESCRIPTIONS[o.area]}
              </span>
              <span className="block text-sm text-slate-500">
                {o.available
                  ? o.findings > 0
                    ? `${o.findings} potential ${o.findings === 1 ? "finding" : "findings"} in your snapshot, ${o.highPriority} high priority`
                    : "No findings in your snapshot"
                  : o.unavailableReason}
              </span>
            </span>
          </label>
        ))}
      </fieldset>

      {selected && planned.length > 0 && (
        <section className="space-y-4" aria-labelledby="planned-questions">
          <div className="space-y-1">
            <SectionHeading id="planned-questions" icon={MessageCircleQuestion}>
              The questions we&apos;ll ask
            </SectionHeading>
            <p className="text-sm text-slate-500">
              Written from your website and confirmed facts. Edit the wording if a buyer would put it differently. Re-audits
              ask exactly these questions again, so results stay comparable.
            </p>
          </div>
          <ol className="space-y-4">
            {planned.map((q, i) => (
              <li key={`${selected}-${q.promptId}`} className="space-y-1.5">
                <label htmlFor={`q-${q.promptId}`} className="block text-sm text-slate-500">
                  Question {i + 1} ·{" "}
                  {q.type === "discovery" ? "Doesn't name you (measures whether AI mentions you)" : "About your company"}
                </label>
                <Textarea
                  id={`q-${q.promptId}`}
                  value={texts[i]}
                  onChange={(e) => setText(i, e.target.value)}
                  rows={2}
                  maxLength={300}
                  aria-invalid={Boolean(problems[i])}
                  aria-describedby={problems[i] ? `q-${q.promptId}-error` : undefined}
                  className="text-base"
                />
                {problems[i] && (
                  <p id={`q-${q.promptId}-error`} className="flex items-start gap-1.5 text-sm text-red-700">
                    <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    {problems[i]}
                  </p>
                )}
              </li>
            ))}
          </ol>
          {edits[selected] && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEdits((e) => ({ ...e, [selected]: undefined }))}
            >
              <RotateCcw aria-hidden="true" />
              Use the suggested questions
            </Button>
          )}
        </section>
      )}

      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-sm text-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            {error}
            {capReached && (
              <>
                {" "}
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a redirect, not prefetched */}
                <a href="/sample" className="font-medium text-indigo-600 underline-offset-4 hover:underline">
            See the sample report
          </a>
              </>
            )}
          </span>
        </p>
      )}

      <div className="flex flex-col gap-2 border-t pt-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-500">5 buyer questions, each asked 3 times. Usually a few minutes.</p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
          {coverageHref && (
            <Button asChild size="lg" variant="outline">
              <Link href={coverageHref}>Check your website coverage</Link>
            </Button>
          )}
          <Button size="lg" onClick={start} disabled={starting || !selected || problems.some(Boolean)}>
            {starting && <Loader2 className="animate-spin" aria-hidden="true" />}
            Run deep audit (5 questions, 3 runs each)
          </Button>
        </div>
      </div>
    </div>
  );
}
