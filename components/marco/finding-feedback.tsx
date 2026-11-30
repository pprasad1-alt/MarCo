"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ThumbsDown, ThumbsUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Verdict = "yes" | "no";
type Reason = "wrong_fact" | "wrong_label" | "not_relevant" | "other";

const REASONS: { value: Reason; label: string }[] = [
  { value: "wrong_fact", label: "The fact is wrong" },
  { value: "wrong_label", label: "Wrong label" },
  { value: "not_relevant", label: "Not relevant" },
  { value: "other", label: "Other" },
];
const REASON_TEXT = Object.fromEntries(REASONS.map((r) => [r.value, r.label])) as Record<Reason, string>;

/**
 * "Is this finding right? Yes / No". "No" asks for a reason and an optional note.
 * For deep-audit issues ("issue"), No also sets the issue aside, and Yes brings it back.
 */
export function FindingFeedback({
  auditId,
  findingId,
  initial,
  kind = "finding",
  compact = false,
}: {
  auditId: string;
  findingId: string;
  initial?: { verdict: Verdict; reason: Reason | null };
  kind?: "finding" | "issue";
  compact?: boolean;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial ?? null);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<Reason>("wrong_label");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(verdict: Verdict) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ auditId, findingId, verdict, ...(verdict === "no" ? { reason, note: note.trim() || undefined } : {}) }),
    }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) return setError(body.error ?? "We couldn't save that. Please try again.");
    setSaved({ verdict, reason: verdict === "no" ? reason : null });
    setAsking(false);
    if (kind === "issue") router.refresh();
  }

  if (saved && !asking) {
    return (
      <p className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600 print:hidden", compact && "text-xs")} role="status">
        {saved.verdict === "yes" ? (
          <ThumbsUp className="size-4 text-green-700" aria-hidden="true" />
        ) : (
          <ThumbsDown className="size-4 text-slate-500" aria-hidden="true" />
        )}
        {saved.verdict === "yes"
          ? "You said this finding is right."
          : `You said this isn't right${saved.reason ? ` (${REASON_TEXT[saved.reason].toLowerCase()})` : ""}${kind === "issue" ? ", so it's set aside" : ""}.`}
        <button type="button" className="text-indigo-600 hover:underline" onClick={() => (saved.verdict === "no" ? send("yes") : setAsking(true))}>
          {saved.verdict === "no" ? "Undo" : "Change"}
        </button>
      </p>
    );
  }

  return (
    <div className="space-y-2 print:hidden">
      <div className={cn("flex flex-wrap items-center gap-2 text-sm text-slate-600", compact && "text-xs")}>
        <span>Is this finding right?</span>
        <Button size="sm" variant="outline" className={cn(compact && "h-7 px-2")} disabled={busy} onClick={() => send("yes")}>
          <ThumbsUp aria-hidden="true" />
          Yes
        </Button>
        <Button size="sm" variant="outline" className={cn(compact && "h-7 px-2")} disabled={busy} onClick={() => setAsking(true)} aria-expanded={asking}>
          <ThumbsDown aria-hidden="true" />
          No
        </Button>
        {busy && <Loader2 className="size-4 animate-spin text-slate-500" aria-hidden="true" />}
      </div>
      {asking && (
        <fieldset className="space-y-2 rounded-lg border bg-slate-50 p-3 text-sm">
          <legend className="sr-only">Why isn&apos;t it right?</legend>
          <p className="font-medium text-slate-800">What&apos;s wrong with it?</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {REASONS.map((r) => (
              <label key={r.value} className="inline-flex items-center gap-1.5">
                <input type="radio" name={`reason-${findingId}`} value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} className="accent-indigo-600" />
                {r.label}
              </label>
            ))}
          </div>
          <label className="block space-y-1">
            <span className="text-slate-600">Anything else? (optional)</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} className="w-full rounded-md border border-input bg-white px-2 py-1.5 text-base" />
          </label>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => send("no")} disabled={busy}>
              {kind === "issue" ? "Save and set aside" : "Save"}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setAsking(false)}>
              Cancel
            </Button>
          </div>
        </fieldset>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
