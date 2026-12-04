import type { Metadata } from "next";
import Link from "next/link";
import { Info } from "lucide-react";
import { PageBand } from "@/components/marco/page-band";
import { CONTACT_EMAIL, TAGLINE } from "@/lib/site";

export const metadata: Metadata = {
  title: "About · MarCo",
  description: "Who builds MarCo, what it is, and how to reach the team.",
};

export default function AboutPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-8 text-slate-700">
      <PageBand inner="max-w-2xl" icon={Info} eyebrow="About" title="About MarCo">
        <p className="text-slate-600">{TAGLINE}</p>
      </PageBand>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">What MarCo is</h2>
        <p>
          MarCo shows founder-led B2B software companies how AI assistants describe them. It asks the questions buyers
          ask, checks the answers against facts from the company&apos;s own website, and recommends a specific correction,
          or tells you when none is needed. Drafts in your brand voice, using only facts you confirmed. Diagnosis is the
          product: MarCo never publishes anything for you.
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Who builds it</h2>
        <p>
          MarCo is built by Paridhi Prasad and team for a UMD Smith MBA course. It is a prototype, offered free of
          charge while we learn what founders need.
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Contact</h2>
        <p>
          Questions, feedback or a request to delete your data:{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-indigo-600 underline underline-offset-2">
            {CONTACT_EMAIL}
          </a>
          . See also our{" "}
          <Link href="/privacy" className="text-indigo-600 underline underline-offset-2">
            privacy page
          </Link>
          .
        </p>
      </section>
    </article>
  );
}
