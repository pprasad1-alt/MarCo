"use client";

import { useRef, useState } from "react";
import { ChevronDown, CircleAlert, CircleCheck, Loader2, MessageSquareQuote, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/marco/info-tip";
import type { BrandVoice } from "@/lib/types";

const MAX = 4000;

/**
 * "Brand voice" on Confirm facts (optional): tone and wording rules, pasted or read from a
 * .txt, .md or .pdf on the server, plus background. Private; used only for how drafts sound.
 */
export function BrandVoiceForm({ brandId, initial }: { brandId: string; initial: BrandVoice | null }) {
  const [rules, setRules] = useState(initial?.rules ?? "");
  const [context, setContext] = useState(initial?.context ?? "");
  const [fileName, setFileName] = useState<string | null>(initial?.fileName ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function send(file?: File) {
    setBusy(true);
    setError(null);
    setSaved(null);
    const form = new FormData();
    form.set("rules", rules);
    form.set("context", context);
    if (fileName) form.set("fileName", fileName);
    if (file) form.set("file", file);
    const res = await fetch(`/api/brands/${brandId}/voice`, { method: "POST", body: form }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (fileRef.current) fileRef.current.value = "";
    if (!res?.ok) return setError(body.error ?? "We couldn't save your brand voice. Please try again.");
    const voice: BrandVoice | null = body.voice ?? null;
    setRules(voice?.rules ?? "");
    setContext(voice?.context ?? "");
    setFileName(voice?.fileName ?? null);
    setSaved(voice ? (file ? `Read ${file.name} and saved.` : "Saved.") : "Brand voice removed.");
  }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError("That file is over 2 MB. Paste the part about tone and wording instead.");
      e.target.value = "";
      return;
    }
    void send(file);
  }

  return (
    <details className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2 font-semibold text-slate-900">
          <MessageSquareQuote className="size-5 text-indigo-600" aria-hidden="true" />
          <span>
            <span className="font-normal text-slate-600">Optional:</span> add your brand voice so drafts sound like you
            {initial && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200">Saved</span>}
          </span>
        </span>
        <ChevronDown className="size-5 shrink-0 text-slate-500 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <form
        className="mt-4 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <p className="text-sm text-slate-700">
          Paste your tone and wording rules, or upload your style guide. Drafts follow it for how they sound. They still
          state only facts you confirmed.{" "}
          <InfoTip label="How MarCo uses your brand voice">
            Brand rules shape tone, wording and terms only. They are never proof of anything: a claim in them (“we&apos;re
            the #1 platform”) is not used unless it is also a fact you confirmed. Your brand voice is private. It never
            appears on share links or saved reports.
          </InfoTip>
        </p>
        <label className="block space-y-1 text-sm">
          <span className="font-medium text-slate-700">Tone and wording rules</span>
          <textarea
            value={rules}
            onChange={(e) => setRules(e.target.value)}
            rows={6}
            maxLength={MAX}
            placeholder={"e.g. Plain, friendly and direct. Say “workspace”, not “account”. No exclamation marks."}
            className="w-full rounded-md border border-input bg-white px-3 py-2 text-base"
          />
          <span className="flex flex-wrap justify-between gap-2 text-slate-500">
            <span>{fileName ? `From ${fileName}` : "Pasted text"}</span>
            <span>
              {rules.length.toLocaleString("en-US")} of {MAX.toLocaleString("en-US")} characters
            </span>
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileRef} id="voice-file" type="file" aria-label="Upload a brand voice file" tabIndex={-1} accept=".txt,.md,.pdf,text/plain,text/markdown,application/pdf" className="sr-only" onChange={onFile} />
          <Button type="button" variant="outline" disabled={busy} onClick={() => fileRef.current?.click()}>
            <Upload aria-hidden="true" />
            Upload a file
          </Button>
          <span className="text-sm text-slate-500">.txt, .md or .pdf, up to 2 MB. About 4,000 characters are kept.</span>
        </div>
        <label className="block space-y-1 text-sm">
          <span className="font-medium text-slate-700">Background (optional)</span>
          <textarea
            value={context}
            onChange={(e) => setContext(e.target.value)}
            rows={3}
            maxLength={MAX}
            placeholder="e.g. Our readers are operations leads at 20 to 200 person companies."
            className="w-full rounded-md border border-input bg-white px-3 py-2 text-base"
          />
          <span className="text-slate-500">Helps drafts fit your audience. Never stated as a fact.</span>
        </label>
        {error && (
          <p role="alert" className="flex items-start gap-1.5 text-sm text-red-700">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}
        {saved && (
          <p role="status" className="flex items-start gap-1.5 text-sm text-emerald-800">
            <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {saved}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="outline" disabled={busy}>
            {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
            Save brand voice
          </Button>
          {(rules || context) && (
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setRules("");
                setContext("");
                setFileName(null);
                setTimeout(() => {
                  const form = new FormData();
                  setBusy(true);
                  fetch(`/api/brands/${brandId}/voice`, { method: "POST", body: form })
                    .then(() => setSaved("Brand voice removed."))
                    .catch(() => setError("We couldn't remove it. Please try again."))
                    .finally(() => setBusy(false));
                });
              }}
            >
              Remove
            </Button>
          )}
        </div>
      </form>
    </details>
  );
}
