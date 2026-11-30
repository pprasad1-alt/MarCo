"use client";

import { useEffect, useState } from "react";
import { Check, CircleAlert, CircleCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GROWTH_PRICE, PLANS, type PlanKey } from "@/lib/pricing";

function Waitlist({ plan }: { plan: PlanKey }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  if (state === "done") {
    return (
      <p role="status" className="flex items-start gap-2 text-sm text-slate-800">
        <CircleCheck className="mt-0.5 size-4 shrink-0 text-green-700" aria-hidden="true" />
        You&apos;re on the list. We&apos;ll email you when {PLANS[plan].name} is available.
      </p>
    );
  }
  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setState("busy");
        setError(null);
        const res = await fetch("/api/waitlist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, plan }) }).catch(() => null);
        const body = res ? await res.json().catch(() => ({})) : {};
        if (!res?.ok) {
          setError(body.error ?? "We couldn't add you. Please try again.");
          setState("idle");
          return;
        }
        setState("done");
      }}
    >
      <label htmlFor={`wl-${plan}`} className="sr-only">
        Your email for the {PLANS[plan].name} waitlist
      </label>
      <input
        id={`wl-${plan}`}
        type="email"
        required
        autoComplete="email"
        placeholder="you@company.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="h-10 w-full rounded-md border border-input bg-white px-3 text-base"
      />
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-sm text-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" variant={plan === "starter" ? "default" : "outline"} disabled={state === "busy" || !email.trim()}>
        {state === "busy" && <Loader2 className="animate-spin" aria-hidden="true" />}
        Join the waitlist
      </Button>
    </form>
  );
}

/** The plans, with the Starter price this browser sees (assigned on first view). */
export function PricingPlans({ initialPrice }: { initialPrice: number | null }) {
  const [price, setPrice] = useState<number | null>(initialPrice);
  useEffect(() => {
    const t = setTimeout(() => {
      void fetch("/api/pricing/view", { method: "POST" })
        .then((r) => r.json())
        .then((b) => typeof b.price === "number" && setPrice(b.price))
        .catch(() => undefined);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const plans: { key: PlanKey; price: number | null }[] = [
    { key: "starter", price },
    { key: "growth", price: GROWTH_PRICE },
  ];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {plans.map(({ key, price: p }) => (
        <article key={key} className="flex flex-col gap-4 rounded-xl border p-6">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-tight">{PLANS[key].name}</h2>
            <p className="text-slate-900">
              {p === null ? (
                <span className="inline-block h-9 w-24 animate-pulse rounded bg-slate-100" aria-label="Loading price" />
              ) : (
                <>
                  <span className="font-mono text-3xl font-semibold">${p}</span>
                  <span className="text-slate-500"> / month</span>
                </>
              )}
            </p>
          </div>
          <ul className="flex-1 space-y-2 text-sm text-slate-700">
            {PLANS[key].features.map((f) => (
              <li key={f} className="flex items-start gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-indigo-600" aria-hidden="true" />
                {f}
              </li>
            ))}
          </ul>
          <Waitlist plan={key} />
        </article>
      ))}
    </div>
  );
}
