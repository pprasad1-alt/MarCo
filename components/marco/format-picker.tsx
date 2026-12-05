"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { DRAFT_FORMATS, FORMAT_HINTS, FORMAT_LABELS, type DraftFormat } from "@/lib/draft-formats";
import { cn } from "@/lib/utils";

/** "Correction format" on the action card: page section, FAQ answer or listing correction request. */
export function FormatPicker({ actionId, current, disabled }: { actionId: string; current: DraftFormat; disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<DraftFormat | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function choose(format: DraftFormat) {
    if (format === current) return router.push(`/action/${actionId}/draft`);
    setBusy(format);
    setError(null);
    const res = await fetch(`/api/actions/${actionId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ op: "format", format }),
    }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    setBusy(null);
    if (!res?.ok) return setError(body.error ?? "We couldn't change the format. Please try again.");
    router.push(`/action/${actionId}/draft`);
  }

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-slate-700">Correction format</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {DRAFT_FORMATS.map((f) => {
          const selected = f === current;
          return (
            <button
              key={f}
              type="button"
              aria-pressed={selected}
              disabled={disabled || busy !== null}
              onClick={() => void choose(f)}
              className={cn(
                "min-h-11 rounded-xl border p-3 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                selected ? "border-indigo-600 bg-indigo-50 text-slate-900 ring-1 ring-indigo-600" : "border-slate-200 bg-white text-slate-800 hover:border-indigo-300",
              )}
            >
              <span className="flex items-center gap-1.5 font-semibold">
                {busy === f && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {FORMAT_LABELS[f]}
                {selected && <span className="font-normal text-indigo-700">(current)</span>}
              </span>
              <span className="mt-1 block text-slate-600">{FORMAT_HINTS[f]}</span>
            </button>
          );
        })}
      </div>
      <p className="text-sm text-slate-600">Every format uses only your confirmed facts, and every sentence is checked before you can approve it.</p>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </fieldset>
  );
}
