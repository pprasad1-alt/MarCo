"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function OwnerPassForm({ configured, active }: { configured: boolean; active: boolean }) {
  const router = useRouter();
  const [phrase, setPhrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(body: { phrase?: string; remove?: boolean }) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/owner", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(
      () => null,
    );
    const data = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) return setError(data.error ?? "That didn't work. Please try again.");
    setPhrase("");
    router.refresh();
  }

  if (!configured) {
    return (
      <p className="rounded-2xl border border-slate-200 bg-white shadow-sm p-6 text-slate-600">
        The owner pass isn&apos;t set up yet. Add <code className="font-mono text-sm">MARCO_OWNER_KEY</code> (a secret phrase
        of at least 12 characters) to the project&apos;s environment variables in Vercel, redeploy, then come back here.
      </p>
    );
  }
  if (active) {
    return (
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
        <p className="flex items-start gap-2 text-slate-800">
          <CircleCheck className="mt-0.5 size-5 shrink-0 text-green-700" aria-hidden="true" />
          This browser has the owner pass.
        </p>
        <Button variant="outline" onClick={() => send({ remove: true })} disabled={busy}>
          Remove the owner pass from this browser
        </Button>
      </div>
    );
  }
  return (
    <form
      className="space-y-3 rounded-2xl border border-slate-200 bg-white shadow-sm p-6"
      onSubmit={(e) => {
        e.preventDefault();
        void send({ phrase });
      }}
    >
      <label htmlFor="owner-phrase" className="block text-sm font-medium text-slate-700">
        Owner phrase
      </label>
      <input
        id="owner-phrase"
        type="password"
        autoComplete="current-password"
        value={phrase}
        onChange={(e) => setPhrase(e.target.value)}
        className="h-11 w-full rounded-md border border-input bg-white px-3 text-base"
      />
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-sm text-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy || !phrase.trim()}>
        {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
        Give this browser the owner pass
      </Button>
    </form>
  );
}
