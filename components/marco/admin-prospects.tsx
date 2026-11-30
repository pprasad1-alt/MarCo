"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CircleAlert, Copy, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ProspectForm() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="space-y-2 rounded-2xl border border-slate-200 bg-white shadow-sm p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const res = await fetch("/api/admin/prospects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) }).catch(() => null);
        const body = res ? await res.json().catch(() => ({})) : {};
        if (!res?.ok) {
          setBusy(false);
          return setError(body.error ?? "Couldn't start it. Please try again.");
        }
        router.push(`/snapshot/${body.auditId}`);
      }}
    >
      <label htmlFor="prospect-url" className="block text-sm font-medium text-slate-700">
        Company website
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input id="prospect-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="acme.com" className="h-10 w-full min-w-0 rounded-md border border-input bg-white px-3 text-base sm:flex-1" />
        <Button type="submit" disabled={busy || !url.trim()}>
          {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
          Run prospect snapshot
        </Button>
      </div>
      <p className="text-sm text-slate-500">Uses 5 of Gemini&apos;s daily answers. Nothing is sent to the company.</p>
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-sm text-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </form>
  );
}

export function ProspectDraft({ auditId }: { auditId: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!draft) {
    return (
      <div className="space-y-2">
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            const res = await fetch(`/api/admin/prospects/${auditId}/share`, { method: "POST" }).catch(() => null);
            const body = res ? await res.json().catch(() => ({})) : {};
            setBusy(false);
            if (!res?.ok) return setError(body.error ?? "Couldn't create it. Please try again.");
            setDraft(body.draft);
            setShareUrl(body.shareUrl);
          }}
        >
          {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
          Create share link and email draft
        </Button>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        Private share link (30 days): <span className="font-mono break-all">{shareUrl}</span>
      </p>
      <label htmlFor="prospect-draft" className="block text-sm font-medium text-slate-700">
        Email draft (edit before sending it yourself; MarCo never sends it)
      </label>
      <textarea id="prospect-draft" value={draft} onChange={(e) => setDraft(e.target.value)} rows={16} className="w-full rounded-md border border-input bg-white p-3 font-mono text-sm" />
      <Button
        variant="outline"
        onClick={async () => {
          await navigator.clipboard?.writeText(draft).catch(() => undefined);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {copied ? "Copied" : "Copy email draft"}
      </Button>
    </div>
  );
}
