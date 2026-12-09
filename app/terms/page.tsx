import type { Metadata } from "next";
import { Scale } from "lucide-react";
import { PageBand } from "@/components/marco/page-band";
import { Suspense } from "react";
import { AccountsAware } from "@/components/marco/live-mode";

export const metadata: Metadata = { title: "Terms · MarCo", description: "The plain-language terms for using the MarCo prototype." };

export default function TermsPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-8 text-slate-700">
      <PageBand inner="max-w-2xl" icon={Scale} eyebrow="Legal" title="Terms of use">
        <p className="text-sm text-slate-600">Last updated 30 November 2026. MarCo is a prototype, offered free of charge.</p>
      </PageBand>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">What MarCo does</h2>
        <p>
          MarCo asks AI assistants questions a buyer might ask, compares the answers with facts from your website, and
          suggests corrections. AI answers change from one run to the next, so results are samples, and any change after a
          correction is directional, not proof of cause. MarCo doesn&apos;t guarantee any improvement.
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Your part</h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Audit only companies you work for or have permission to audit.</li>
          <li>Check the facts you confirm and every draft before you use it. You decide what to publish.</li>
          <li>Don&apos;t try to get around the free limits or access other people&apos;s audits.</li>
        </ul>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">What MarCo never does</h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>It never publishes anything for you. “Published” is set only by you.</li>
          <li>It never invents AI answers, citations or facts. If a service fails, you see an error.</li>
        </ul>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Free limits</h2>
        <p>
          {/* Follows MARCO_ACCOUNTS, read at request time (see AccountsAware). */}
          <Suspense>
            <AccountsAware>
              {(accounts) =>
                accounts
                  ? "Free accounts include 1 deep audit, 1 corrective draft and 1 re-audit,"
                  : "Each company gets 1 free deep audit, 1 corrective draft and 1 re-audit,"
              }
            </AccountsAware>
          </Suspense>{" "}
          and live snapshots are limited per hour
          and per day so the service stays free. Limits may change while MarCo is a prototype.
        </p>
      </section>
    </article>
  );
}
