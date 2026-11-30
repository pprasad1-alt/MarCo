import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Info } from "lucide-react";
import { PricingPlans } from "@/components/marco/pricing-plans";
import { parsePrice, PRICE_COOKIE } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "Pricing · MarCo",
  description: "MarCo's free snapshot and upcoming paid plans for founder-led B2B SaaS teams.",
};

export default async function PricingPage() {
  await connection();
  const initial = parsePrice((await cookies()).get(PRICE_COOKIE)?.value);
  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight">Pricing</h1>
        <p className="text-slate-600">
          The free snapshot and a free account (1 deep audit, 1 corrective draft, 1 re-audit) are available now.
        </p>
        <p role="note" className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
          <Info className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden="true" />
          Paid plans are coming soon. Join the waitlist and we&apos;ll let you know.
        </p>
      </header>
      <PricingPlans initialPrice={initial} />
      <p className="text-sm text-slate-500">
        We only use your email to tell you when the plan is available. See our{" "}
        <Link href="/privacy" className="text-indigo-600 hover:underline">
          privacy notice
        </Link>
        .
      </p>
    </div>
  );
}
