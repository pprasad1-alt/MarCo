"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CircleAlert, Loader2, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Runs the website coverage check (a batch per request) and refreshes the page when done. */
export function CoverageRunner({ auditId }: { auditId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string>("Checking your pages against each question…");
  const started = useRef(false);

  async function run() {
    setError(null);
    for (let i = 0; i < 10; i++) {
      const res = await fetch(`/api/audits/${auditId}/coverage`, { method: "POST" }).catch(() => null);
      const body = res ? await res.json().catch(() => ({})) : {};
      if (!res?.ok) {
        if (res?.status === 429 && body.waitSeconds) {
          setProgress(`Waiting for Gemini’s rate limit, retrying in ${body.waitSeconds}s…`);
          await new Promise((r) => setTimeout(r, Math.min(60, body.waitSeconds) * 1000));
          continue;
        }
        return setError(body.error ?? "MarCo couldn't check your website coverage. Please try again.");
      }
      if (body.done) return router.refresh();
      setProgress(`Checked ${body.batchesDone} of ${body.batches} groups of pages…`);
    }
    setError("This is taking longer than expected. Please try again.");
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error) {
    return (
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p role="alert" className="flex items-start gap-2 text-slate-800">
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-red-700" aria-hidden="true" />
          {error}
        </p>
        <Button onClick={() => void run()}>
          <RotateCw aria-hidden="true" /> Try again
        </Button>
      </div>
    );
  }
  return (
    <p role="status" className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-6 text-slate-700 shadow-sm">
      <Loader2 className="size-5 animate-spin text-indigo-600" aria-hidden="true" />
      {progress}
    </p>
  );
}

/** "Make an action card" for one coverage result (or a link to the one already made). */
export function CoverageActionButton({ auditId, promptId, actionId, primary }: { auditId: string; promptId: string; actionId: string | null; primary?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (actionId) {
    return (
      <Button asChild variant="outline" size="sm">
        <Link href={`/action/${actionId}`}>
          Open action card <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant={primary ? "default" : "outline"}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const res = await fetch(`/api/audits/${auditId}/coverage/action`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ promptId }),
          }).catch(() => null);
          const body = res ? await res.json().catch(() => ({})) : {};
          setBusy(false);
          if (!res?.ok) return setError(body.error ?? "We couldn't make the action card. Please try again.");
          router.push(`/action/${body.actionId}`);
        }}
      >
        {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
        Make an action card
      </Button>
      {error && (
        <span role="alert" className="text-sm text-red-700">
          {error}
        </span>
      )}
    </span>
  );
}
