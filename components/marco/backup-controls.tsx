"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** "Save as demo backup" (debug only). */
export function SaveBackupButton({ auditId, saved }: { auditId: string; saved: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (saved) return <p className="text-sm text-slate-500">Saved as a demo backup. <a className="text-indigo-600 hover:underline" href="/backups">See all backups</a></p>;
  return (
    <span className="inline-flex flex-col gap-1">
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const res = await fetch(`/api/audits/${auditId}/backup`, { method: "POST" }).catch(() => null);
          const body = res ? await res.json().catch(() => ({})) : {};
          setBusy(false);
          if (!res?.ok) setError(body.error ?? "Couldn't save the backup.");
          else router.refresh();
        }}
      >
        {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Archive aria-hidden="true" />} Save as demo backup
      </Button>
      {error && <span role="alert" className="text-sm text-red-700">{error}</span>}
    </span>
  );
}
