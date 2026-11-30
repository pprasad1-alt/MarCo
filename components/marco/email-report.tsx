"use client";

import { useState } from "react";
import { CircleCheck, Loader2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";

/** "Email me this report" with a consent line. Shown only when email is set up and the owner is signed in. */
export function EmailReportButton({ auditId, email }: { auditId: string; email: string }) {
  const [open, setOpen] = useState(false);
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  if (state === "sent") {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-slate-700">
        <CircleCheck className="size-4 text-green-700" aria-hidden="true" />
        Sent to {email}.
      </p>
    );
  }
  if (!open) {
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Mail aria-hidden="true" />
        Email me this report
      </Button>
    );
  }
  return (
    <div className="space-y-2 rounded-lg border p-3 text-sm">
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 accent-indigo-600" />
        <span>
          Email this report to <span className="font-medium">{email}</span>. MarCo uses your address only to send this report.
        </span>
      </label>
      <Button
        size="sm"
        disabled={!consent || state === "busy"}
        onClick={async () => {
          setState("busy");
          setError(null);
          const res = await fetch("/api/report/email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ auditId, consent: true }) }).catch(() => null);
          const body = res ? await res.json().catch(() => ({})) : {};
          if (!res?.ok) {
            setError(body.error ?? "We couldn't send it. Please try again.");
            setState("idle");
            return;
          }
          setState("sent");
        }}
      >
        {state === "busy" && <Loader2 className="animate-spin" aria-hidden="true" />}
        Send
      </Button>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
