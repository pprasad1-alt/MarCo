"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Loader2, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

export function SignInForm({ next, mock }: { next: string; mock: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setState("sending");
    const res = await fetch("/api/auth/signin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, next }),
    }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) {
      setError(body.error ?? "We couldn't reach MarCo. Check your connection and try again.");
      setState("idle");
      return;
    }
    if (body.signedIn) {
      router.push(body.next ?? next);
      router.refresh();
      return;
    }
    setState("sent");
  }

  if (state === "sent") {
    return (
      <div role="status" className="space-y-3 rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
        <p className="flex items-start gap-2 font-medium text-slate-900">
          <MailCheck className="mt-0.5 size-5 shrink-0 text-indigo-600" aria-hidden="true" />
          Check your inbox
        </p>
        <p className="text-slate-600">
          We sent a sign-in link to <span className="font-medium">{email}</span>. Open it in this browser to continue.
          It can take a minute to arrive; check your spam folder too.
        </p>
        <Button variant="outline" onClick={() => setState("idle")}>
          Use a different email
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
      <label htmlFor="signin-email" className="block text-sm font-medium text-slate-700">
        Work email
      </label>
      <input
        id="signin-email"
        type="email"
        inputMode="email"
        autoComplete="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "signin-error" : undefined}
        className="h-11 w-full rounded-md border border-input bg-white px-3 text-base"
      />
      {error && (
        <p id="signin-error" role="alert" className="flex items-start gap-1.5 text-sm text-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={state === "sending" || !email.trim()}>
        {state === "sending" && <Loader2 className="animate-spin" aria-hidden="true" />}
        {mock ? "Sign in (mock)" : "Email me a sign-in link"}
      </Button>
    </form>
  );
}
