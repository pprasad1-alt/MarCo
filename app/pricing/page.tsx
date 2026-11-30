import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Tag } from "lucide-react";
import { PageBand } from "@/components/marco/page-band";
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
      <PageBand icon={Tag} eyebrow="Plans" title="Pricing">
        <p className="max-w-2xl text-slate-700">
          Free snapshot, plus 1 deep audit, 1 correction and 1 re-audit per company. Paid plans are coming soon.
        </p>
      </PageBand>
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
