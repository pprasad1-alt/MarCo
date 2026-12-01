"use client";

import { useEffect, useState } from "react";
import { Check, CircleAlert, CircleCheck, Loader2, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { GROWTH_PRICE, PLANS, type PlanKey } from "@/lib/pricing";

/** A plain email check, so the button only turns on once the address looks complete. */
export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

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
        className="h-11 w-full rounded-md border border-input bg-white px-3 text-base focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 focus-visible:outline-none"
      />
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-sm text-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={state === "busy" || !looksLikeEmail(email)}>
        {state === "busy" && <Loader2 className="animate-spin" aria-hidden="true" />}
        Join the waitlist
      </Button>
    </form>
  );
}

/** The plans, with the Starter price this browser sees (assigned on first view). */
export function PricingPlans({ initialPrice, free }: { initialPrice: number | null; free?: React.ReactNode }) {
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
    <div className={cn("grid gap-6 pt-2", free ? "md:grid-cols-3" : "sm:grid-cols-2")}>
      {free}
      {plans.map(({ key, price: p }) => (
        <article
          key={key}
          className={cn(
            "card-lift relative flex flex-col gap-5 rounded-2xl border bg-white p-6 shadow-sm sm:p-8",
            key === "starter" ? "border-2 border-indigo-600 shadow-md" : "border-slate-200",
          )}
        >
          {key === "starter" && (
            <p className="absolute -top-3.5 left-6 inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-3 py-1 text-xs font-semibold text-white shadow-sm">
              <Star className="size-3.5" aria-hidden="true" />
              Recommended
            </p>
          )}
          <div className="space-y-1">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-[28px]">{PLANS[key].name}</h2>
            <p className="text-slate-900">
              {p === null ? (
                <span className="inline-block h-9 w-24 animate-pulse rounded bg-slate-100" aria-label="Loading price" />
              ) : (
                <>
                  <span className="font-mono text-4xl font-bold tracking-tight">${p}</span>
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
