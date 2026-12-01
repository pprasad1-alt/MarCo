"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CircleAlert, Loader2, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FACT_TYPE_FOCUS } from "@/lib/findings";
import { cn } from "@/lib/utils";
import { FOCUS_AREAS, FOCUS_AREA_LABELS, type Fact } from "@/lib/types";
import { AddFactForm } from "@/components/marco/add-fact-form";

type Decision = "confirm" | "reject" | "skip";
type Row = { fact: Fact; decision: Decision; value: string; editing: boolean };

function safeHref(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function initialDecision(f: Fact): Decision {
  if (f.rejected) return "reject";
  return f.confirmed ? "confirm" : "skip";
}

export function FactReview({
  brandId,
  snapshotId,
  facts,
  returnTo = null,
  profile,
}: {
  brandId: string;
  snapshotId: string;
  facts: Fact[];
  /** Where to go after saving (e.g. back to a report). Defaults to the focus area picker. */
  returnTo?: string | null;
  /** Company profile used to write the discovery questions (editable). */
  profile?: { name: string; category: string; competitors: string[]; buyer?: string; useCases?: string[] };
}) {
  const [name, setName] = useState(profile?.name ?? "");
  const [buyer, setBuyer] = useState(profile?.buyer ?? "");
  const [useCases, setUseCases] = useState((profile?.useCases ?? []).join("\n"));
  const [category, setCategory] = useState(profile?.category ?? "");
  const [competitors, setCompetitors] = useState((profile?.competitors ?? []).join(", "));
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(() =>
    facts.map((fact) => ({ fact, decision: initialDecision(fact), value: fact.value, editing: false })),
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const update = (id: string, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.fact.id === id ? { ...r, ...patch } : r)));

  const counts = {
    confirm: rows.filter((r) => r.decision === "confirm").length,
    reject: rows.filter((r) => r.decision === "reject").length,
    skip: rows.filter((r) => r.decision === "skip").length,
  };

  async function save() {
    setError(null);
    if (rows.some((r) => !r.value.trim())) return setError("A fact can't be empty. Fix it or reject it.");
    if (counts.confirm === 0)
      return setError("Confirm at least one fact so MarCo has something to check AI answers against.");
    setSaving(true);
    try {
      const res = await fetch(`/api/brands/${brandId}/facts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decisions: rows.map((r) => ({ id: r.fact.id, decision: r.decision, value: r.value.trim() })),
          ...(profile
            ? {
                profile: {
                  name: name.trim(),
                  category: category.trim(),
                  buyer: buyer.trim(),
                  useCases: useCases
                    .split("\n")
                    .map((u) => u.trim())
                    .filter(Boolean)
                    .slice(0, 3),
                  competitors: competitors
                    .split(",")
                    .map((c) => c.trim())
                    .filter(Boolean)
                    .slice(0, 3),
                },
              }
            : {}),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "We couldn't save your facts. Please try again.");
      router.push(returnTo ?? `/snapshot/${snapshotId}/focus`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't save your facts. Please try again.");
      setSaving(false);
    }
  }

  /** Keyboard shortcuts on a focused fact: C confirm, R reject, E edit, J/K (or arrows) next/previous. */
  function onRowKey(e: React.KeyboardEvent<HTMLLIElement>, r: Row) {
    if (e.target !== e.currentTarget || e.metaKey || e.ctrlKey || e.altKey) return;
    const move = (step: number) => {
      const all = [...document.querySelectorAll<HTMLElement>("[data-fact-row]")];
      all[all.indexOf(e.currentTarget) + step]?.focus();
    };
    const key = e.key.toLowerCase();
    if (key === "c") update(r.fact.id, { decision: r.decision === "confirm" ? "skip" : "confirm", editing: false });
    else if (key === "r") update(r.fact.id, { decision: r.decision === "reject" ? "skip" : "reject", editing: false });
    else if (key === "e") update(r.fact.id, { editing: !r.editing });
    else if (key === "j" || e.key === "ArrowDown") move(1);
    else if (key === "k" || e.key === "ArrowUp") move(-1);
    else return;
    e.preventDefault();
  }

  function renderRow(r: Row) {

          const href = safeHref(r.fact.sourceUrl);
          const inputId = `fact-${r.fact.id}`;
          return (
            <li
              key={r.fact.id}
              tabIndex={0}
              data-fact-row
              onKeyDown={(e) => onRowKey(e, r)}
              aria-label={`Fact: ${r.value}. ${r.decision === "confirm" ? "Confirmed" : r.decision === "reject" ? "Rejected" : "Not reviewed"}. Press C to confirm, R to reject, E to edit.`}
              className={cn(
                "space-y-3 rounded-2xl border border-slate-200 bg-white shadow-sm p-4 outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 sm:p-5",
                r.decision === "confirm" && "border-green-300 bg-green-50/40",
                r.decision === "reject" && "border-slate-200 bg-slate-50",
              )}
            >
              <div className="flex flex-wrap items-center justify-end gap-2 text-sm text-slate-500">
                <span className="flex items-center gap-1.5 font-medium">
                  {r.decision === "confirm" && (
                    <>
                      <Check className="size-4 text-green-700" aria-hidden="true" />
                      <span className="text-green-800">Confirmed</span>
                    </>
                  )}
                  {r.decision === "reject" && (
                    <>
                      <X className="size-4 text-slate-600" aria-hidden="true" />
                      <span className="text-slate-700">Rejected: won&apos;t be used</span>
                    </>
                  )}
                  {r.decision === "skip" && <span className="text-slate-500">Not reviewed</span>}
                </span>
              </div>

              {r.editing ? (
                <div className="space-y-1">
                  <label htmlFor={inputId} className="text-sm font-medium text-slate-700">
                    Edit this fact
                  </label>
                  <input
                    id={inputId}
                    value={r.value}
                    maxLength={300}
                    onChange={(e) => update(r.fact.id, { value: e.target.value })}
                    className="h-10 w-full rounded-md border border-input px-3 text-base focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 focus-visible:outline-none"
                  />
                </div>
              ) : (
                <p className={cn("text-base text-slate-900", r.decision === "reject" && "text-slate-500 line-through")}>
                  {r.value}
                </p>
              )}

              <p className="text-sm break-all text-slate-500">
                {r.fact.addedByFounder && !href ? "Added by you · no source (confirmed by you)" : r.fact.addedByFounder ? "Added by you: " : "Found on: "}
                {href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="text-indigo-600 hover:underline"
                  >
                    {href.replace(/^https?:\/\/(www\.)?/, "")}
                  </a>
                ) : r.fact.addedByFounder ? null : (
                  r.fact.sourceUrl
                )}
                {r.value !== r.fact.value && <span className="text-slate-500"> · edited</span>}
              </p>

              <div className="flex flex-wrap gap-2" role="group" aria-label={`Decision for: ${r.value}`}>
                <Button
                  size="sm"
                  variant={r.decision === "confirm" ? "default" : "outline"}
                  aria-pressed={r.decision === "confirm"}
                  onClick={() =>
                    update(r.fact.id, { decision: r.decision === "confirm" ? "skip" : "confirm", editing: false })
                  }
                >
                  <Check aria-hidden="true" /> {r.decision === "confirm" ? "Confirmed" : "Confirm"}
                </Button>
                <Button size="sm" variant="outline" onClick={() => update(r.fact.id, { editing: !r.editing })}>
                  <Pencil aria-hidden="true" /> {r.editing ? "Done editing" : "Edit"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  aria-pressed={r.decision === "reject"}
                  onClick={() =>
                    update(r.fact.id, { decision: r.decision === "reject" ? "skip" : "reject", editing: false })
                  }
                >
                  <X aria-hidden="true" /> {r.decision === "reject" ? "Undo reject" : "Reject"}
                </Button>
              </div>
            </li>
          );
  }

  const addRow = (fact: Fact) => setRows((rs) => [...rs, { fact, decision: "confirm", value: fact.value, editing: false }]);

  if (rows.length === 0) {
    return (
      <div className="space-y-4">
        <p className="rounded-2xl border border-slate-200 bg-white shadow-sm p-6 text-slate-600">
          We didn&apos;t find any facts on your website to review. Add the key facts yourself so MarCo can check AI answers
          against them.
        </p>
        <AddFactForm brandId={brandId} onAdded={addRow} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          <span className="font-mono">{counts.confirm}</span> confirmed ·{" "}
          <span className="font-mono">{counts.reject}</span> rejected · <span className="font-mono">{counts.skip}</span>{" "}
          not reviewed
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setRows((rs) => rs.map((r) => (r.decision === "skip" ? { ...r, decision: "confirm" } : r)))}
          disabled={counts.skip === 0}
        >
          Confirm all remaining
        </Button>
      </div>

      {profile && (
        <fieldset className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
          <legend className="px-1 text-sm font-semibold text-slate-700">Your company profile</legend>
          <p className="text-sm text-slate-600">
            Used to write the buyer questions. Questions that don&apos;t name you use the category, buyer, use cases and
            competitors. Leave a box empty if it doesn&apos;t apply; MarCo then uses general wording and never invents a
            competitor.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm">
              <span className="font-medium text-slate-700">Company name</span>
              <input
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-white px-3 text-base"
              />
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium text-slate-700">Category buyers search for</span>
              <input
                value={category}
                maxLength={120}
                onChange={(e) => setCategory(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-white px-3 text-base"
              />
            </label>
          </div>
          <label className="block space-y-1 text-sm">
            <span className="font-medium text-slate-700">Main competitors (up to 3, separated by commas)</span>
            <input
              value={competitors}
              maxLength={200}
              onChange={(e) => setCompetitors(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-white px-3 text-base"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium text-slate-700">Who you sell to (e.g. “mid-sized European companies”)</span>
            <input
              value={buyer}
              maxLength={120}
              onChange={(e) => setBuyer(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-white px-3 text-base"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium text-slate-700">
              Main use cases (up to 3, one per line, to follow “What should I use for …”)
            </span>
            <textarea
              value={useCases}
              rows={3}
              maxLength={400}
              onChange={(e) => setUseCases(e.target.value)}
              className="w-full rounded-md border border-input bg-white px-3 py-2 text-base"
            />
          </label>
        </fieldset>
      )}

      <p className="text-sm text-slate-500 pointer-coarse:hidden">
        Keyboard: Tab to a fact, then <kbd className="rounded border px-1 font-mono text-xs">C</kbd> confirm,{" "}
        <kbd className="rounded border px-1 font-mono text-xs">R</kbd> reject, <kbd className="rounded border px-1 font-mono text-xs">E</kbd> edit,{" "}
        <kbd className="rounded border px-1 font-mono text-xs">J</kbd> / <kbd className="rounded border px-1 font-mono text-xs">K</kbd> next or previous.
      </p>

      {FOCUS_AREAS.map((area) => {
        const group = rows.filter((r) => FACT_TYPE_FOCUS[r.fact.factType] === area);
        if (group.length === 0) return null;
        const confirmedHere = group.filter((r) => r.decision === "confirm").length;
        return (
          <section key={area} className="space-y-3" aria-labelledby={`facts-${area}`}>
            <h3 id={`facts-${area}`} className="flex flex-wrap items-baseline justify-between gap-2 font-semibold text-slate-900">
              {FOCUS_AREA_LABELS[area]}
              <span className="text-sm font-normal text-slate-500">
                <span className="font-mono">{confirmedHere}</span> of <span className="font-mono">{group.length}</span> confirmed
              </span>
            </h3>
            <ul className="space-y-3">
              {group.map((r) => renderRow(r))}
            </ul>
          </section>
        );
      })}

      <AddFactForm brandId={brandId} onAdded={addRow} />

      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-sm text-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      <p className="border-t pt-6 text-sm text-slate-500">
        Facts you don&apos;t confirm stay unconfirmed, and findings about them stay “potential”.
      </p>
      {/* On phones the save button stays in view at the bottom of the screen while you work down the list. */}
      <div className="sticky bottom-0 z-20 -mx-4 flex items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-[0_-4px_12px_-6px_rgb(15_23_42/0.12)] backdrop-blur sm:static sm:mx-0 sm:justify-end sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none sm:backdrop-blur-none print:hidden">
        <p className="min-w-0 text-sm leading-tight text-slate-600 sm:hidden">
          <span className="font-mono font-semibold text-slate-900">{counts.confirm}</span> of{" "}
          <span className="font-mono">{rows.length}</span> confirmed
        </p>
        <Button size="lg" onClick={save} disabled={saving}>
          {saving && <Loader2 className="animate-spin" aria-hidden="true" />}
          {returnTo ? "Save and return to the report" : "Save and choose a focus area"}
        </Button>
      </div>
    </div>
  );
}
