"use client";

import { useState } from "react";
import { CircleAlert, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FOCUS_AREAS, FOCUS_AREA_LABELS, type Fact, type FocusArea } from "@/lib/types";

/** "Add a missing fact": text, focus area and an optional source link. */
export function AddFactForm({ brandId, onAdded }: { brandId: string; onAdded: (fact: Fact) => void }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [focusArea, setFocusArea] = useState<FocusArea>("product_features");
  const [sourceUrl, setSourceUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        Add a missing fact
      </Button>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/brands/${brandId}/facts/add`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value, focusArea, ...(sourceUrl.trim() ? { sourceUrl } : {}) }),
    }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) return setError(body.error ?? "We couldn't add that fact. Please try again.");
    onAdded(body.fact);
    setValue("");
    setSourceUrl("");
    setOpen(false);
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-2xl border border-dashed border-slate-300 p-4 sm:p-5" aria-labelledby="add-fact-title">
      <h3 id="add-fact-title" className="font-semibold text-slate-900">
        Add a missing fact
      </h3>
      <p className="text-sm text-slate-600">
        Something true about your company that MarCo didn&apos;t find. It&apos;s marked “confirmed by you” and used to check
        AI answers, but never shown on share links.
      </p>
      <label className="block space-y-1 text-sm">
        <span className="font-medium text-slate-700">The fact</span>
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          rows={2}
          maxLength={300}
          required
          placeholder="e.g. Integrates with Microsoft Teams"
          className="w-full rounded-md border border-input bg-white px-3 py-2 text-base"
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-sm">
          <span className="font-medium text-slate-700">Focus area</span>
          <select
            value={focusArea}
            onChange={(e) => setFocusArea(e.target.value as FocusArea)}
            className="h-10 w-full rounded-md border border-input bg-white px-3 text-base"
          >
            {FOCUS_AREAS.map((a) => (
              <option key={a} value={a}>
                {FOCUS_AREA_LABELS[a]}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1 text-sm">
          <span className="font-medium text-slate-700">Source link (optional)</span>
          <input
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            inputMode="url"
            placeholder="https://yourcompany.com/page"
            className="h-10 w-full rounded-md border border-input bg-white px-3 text-base"
          />
        </label>
      </div>
      <p className="text-sm text-slate-500">
        Without a source, a draft can only use this fact after you tick “I confirm this myself” next to that sentence.
      </p>
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-sm text-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || value.trim().length < 3}>
          {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
          Add fact
        </Button>
        <Button type="button" variant="outline" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
