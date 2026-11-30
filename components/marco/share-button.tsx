"use client";

import { useState } from "react";
import { Check, Copy, Loader2, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** "Share this snapshot": creates a 30-day public link showing only public-source findings. */
export function ShareButton({ auditId, size = "default" }: { auditId: string; size?: "default" | "sm" }) {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/share", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ auditId }) }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) return setError(body.error ?? "We couldn't create a link. Please try again.");
    setUrl(body.url);
  }

  async function copy() {
    if (!url) return;
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-2">
      {url ? (
        <div className="space-y-2">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input readOnly value={url} aria-label="Share link" onFocus={(e) => e.currentTarget.select()} className="h-10 w-full min-w-0 rounded-md border bg-white px-3 font-mono text-sm sm:flex-1" />
            <Button variant="outline" onClick={copy}>
              {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              {copied ? "Copied" : "Copy link"}
            </Button>
          </div>
          <p className="text-sm text-slate-500">
            Anyone with this link can see the AI answers and potential findings, but not your confirmed facts, drafts or
            deep audits. It expires in 30 days; you can turn it off in your account.
          </p>
        </div>
      ) : (
        <Button variant="outline" size={size} onClick={create} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Share2 aria-hidden="true" />}
          Share this snapshot
        </Button>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
