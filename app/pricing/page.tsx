import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Check, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { accountsOn } from "@/lib/accounts";
import { PageBand } from "@/components/marco/page-band";
import { PricingPlans } from "@/components/marco/pricing-plans";
import { parsePrice, pinnedPrice, PRICE_COOKIE } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "Pricing · MarCo",
  description: "MarCo's free snapshot and upcoming paid plans for founder-led B2B SaaS teams.",
};

/** The free tier: what's free today, with the page's main action. */
function FreePlan({ accounts }: { accounts: boolean }) {
  const features = [
    "Free snapshot: 5 buyer questions",
    "“Can AI tools read your site?” check",
    "Website coverage check",
    accounts ? "With a free account: 1 deep audit per company" : "1 deep audit per company (5 questions, 3 runs)",
    "1 correction with a sourced draft",
    "Draft in your brand voice",
    "1 re-audit with the same questions",
  ];
  return (
    <article className="card-lift flex flex-col gap-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-[28px]">Free</h2>
        <p className="text-slate-900">
          <span className="font-mono text-4xl font-bold tracking-tight">$0</span>
          <span className="text-slate-500"> available now</span>
        </p>
      </div>
      <ul className="flex-1 space-y-2 text-sm text-slate-700">
        {features.map((f) => (
          <li key={f} className="flex items-start gap-2">
            <Check className="mt-0.5 size-4 shrink-0 text-indigo-600" aria-hidden="true" />
            {f}
          </li>
        ))}
      </ul>
      <Button asChild size="lg" className="w-full">
        <Link href="/#snapshot-form">Run a free snapshot</Link>
      </Button>
    </article>
  );
}

export default async function PricingPage() {
  await connection();
  const initial = pinnedPrice() ?? parsePrice((await cookies()).get(PRICE_COOKIE)?.value);
  return (
    <div className="space-y-8">
      <PageBand icon={Tag} eyebrow="Plans" title="Pricing">
        <p className="max-w-2xl text-slate-700">
          Free snapshot, plus 1 deep audit, 1 correction and 1 re-audit per company. Paid plans are coming soon.
        </p>
      </PageBand>
      <PricingPlans initialPrice={initial} free={<FreePlan accounts={accountsOn()} />} />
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
