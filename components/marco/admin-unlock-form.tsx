"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Enter MARCO_ADMIN_KEY once per browser (accounts off). */
export function AdminUnlockForm({ configured, unlocked, next }: { configured: boolean; unlocked: boolean; next: string }) {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(body: { key?: string; lock?: boolean }) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/admin/unlock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(
      () => null,
    );
    const data = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) return setError(data.error ?? "That didn't work. Please try again.");
    setKey("");
    if (body.lock) return router.refresh();
    router.push(next);
    router.refresh();
  }

  if (!configured) {
    return (
      <p className="rounded-2xl border border-slate-200 bg-white shadow-sm p-6 text-slate-600">
        Admin unlock isn&apos;t set up yet. Add <code className="font-mono text-sm">MARCO_ADMIN_KEY</code> (a secret phrase
        of at least 12 characters) to the project&apos;s environment variables in Vercel, redeploy, then come back here.
      </p>
    );
  }
  if (unlocked) {
    return (
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
        <p className="flex items-start gap-2 text-slate-800">
          <CircleCheck className="mt-0.5 size-5 shrink-0 text-green-700" aria-hidden="true" />
          Admin pages are unlocked in this browser.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => router.push(next)}>Go to the admin page</Button>
          <Button variant="outline" onClick={() => send({ lock: true })} disabled={busy}>
            Lock admin pages in this browser
          </Button>
        </div>
      </div>
    );
  }
  return (
    <form
      className="space-y-3 rounded-2xl border border-slate-200 bg-white shadow-sm p-6"
      onSubmit={(e) => {
        e.preventDefault();
        void send({ key });
      }}
    >
      <label htmlFor="admin-key" className="block text-sm font-medium text-slate-700">
        Admin key
      </label>
      <input
        id="admin-key"
        type="password"
        autoComplete="current-password"
        value={key}
        onChange={(e) => setKey(e.target.value)}
        className="h-11 w-full rounded-md border border-input bg-white px-3 text-base"
      />
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-sm text-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy || !key.trim()}>
        {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
        Unlock admin pages
      </Button>
    </form>
  );
}
