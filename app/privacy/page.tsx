import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { PageBand } from "@/components/marco/page-band";
import { Suspense } from "react";
import { AccountsAware } from "@/components/marco/live-mode";
import { CONTACT_EMAIL } from "@/lib/site";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy · MarCo",
  description: "What MarCo sends to Gemini and Tavily, what it stores, and how to delete your data.",
};

export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-8 text-slate-700">
      <PageBand inner="max-w-2xl" icon={ShieldCheck} eyebrow="Legal" title="Privacy notice">
        <p className="text-sm text-slate-600">Last updated 30 November 2026 (pricing waitlist, report emails and step counts added). MarCo is a prototype.</p>
      </PageBand>
      {/* The wording follows MARCO_ACCOUNTS, read at request time (see AccountsAware). */}
      <Suspense>
        <AccountsAware>{(accounts) => <PrivacySections accounts={accounts} />}</AccountsAware>
      </Suspense>
    </article>
  );
}

/** With accounts off (MARCO_ACCOUNTS), nothing here mentions accounts or sign-in; turning them on restores it. */
function PrivacySections({ accounts }: { accounts: boolean }) {
  return (
    <>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">What MarCo sends to other services</h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <span className="font-medium">Tavily</span> reads your company&apos;s public website: the address you enter and
            up to 5 of its public pages (pricing, product, integrations, about, customers). In simulation mode, Tavily also
            runs the buyer questions as web searches.
          </li>
          <li>
            <span className="font-medium">Google Gemini</span> receives that public website text, the buyer questions,
            and the AI answers, to read your facts, answer the questions and check the answers.
          </li>
          <li>
            If you add a brand voice, Gemini also receives it when it writes a draft, as guidance for tone and wording only.
          </li>
          <li>
            We send only public website content, the questions and the brand voice you add.{" "}
            {accounts ? "We never send your email address or account details to either service." : "We never send anything personal to either service."}
          </li>
          {accounts && (
            <li>
              If you choose “Email me this report”, your email address and the report summary are sent to our email provider
              (Resend) to deliver it. Only to you, only when you ask.
            </li>
          )}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">What MarCo stores</h2>
        <ul className="list-disc space-y-1.5 pl-5">
          {accounts && <li>Your email address and sign-in details (Supabase handles sign-in; there are no passwords).</li>}
          <li>
            For each company you audit: the website text MarCo read, the facts and your edits to them, the questions,
            the AI answers with their sources, findings, corrections and drafts.
          </li>
          <li>
            Your brand voice, if you add one (up to about 4,000 characters of pasted or uploaded text; the file itself isn&apos;t
            kept). It is private: never shown on share links or saved reports.
          </li>
          <li>Share links you create (only a scrambled fingerprint of each link) and how much of your free allowance you&apos;ve used.</li>
          <li>
            To prevent misuse: a scrambled fingerprint of your network address for hourly limits (never the address
            itself), and a private random token in a cookie that links{" "}
            {accounts ? "snapshots you run before signing in to your browser." : "your snapshots to your browser."}
          </li>
          <li>
            Counts of steps taken (for example “snapshot started” or “draft approved”),{" "}
            {accounts ? "with your account id if you're signed in and nothing else personal." : "with nothing personal."} Visitors
            aren&apos;t tracked across visits.
          </li>
          <li>If you join a pricing waitlist: your email, the plan and the price you were shown. We use it only to tell you when the plan is available.</li>
          <li>Which of two test prices you see on the pricing page, in a cookie, so the price stays the same when you come back.</li>
          <li>Technical logs with ids and error types, never your website text, answers or keys.</li>
        </ul>
        <p>
          Data is stored with Supabase. Your audits are private to{" "}
          {accounts ? "your account" : "the browser that ran them"} unless you create a share link.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Share links</h2>
        <p>
          A share link shows a snapshot&apos;s AI answers and potential findings, compared with facts as published on your
          website. It never shows the facts you confirmed or edited, your drafts or deep audits. Links expire after 30 days,
          and you can turn them off at any time{accounts ? " from your account" : " from the report page"}.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Deleting your data</h2>
        <p>
          On any of your reports, choose “Delete my data”. After you confirm, MarCo permanently deletes that company&apos;s
          audits, facts, findings, drafts, brand voice and share links{accounts ? "" : " for this browser"}. Share links you sent
          stop working. Free audits you&apos;ve already used stay used. Saved demo reports can only be deleted by the site admin.
        </p>
        {accounts ? (
          <p>
            To delete everything at once, go to{" "}
            <Link href="/account" className="text-indigo-600 hover:underline">
              your account
            </Link>{" "}
            and choose “Delete my account and data”. This permanently deletes your companies, audits, facts, findings,
            drafts, share links and your login. Snapshots you ran without signing in are deleted with your account once
            they&apos;re linked to it.
          </p>
        ) : (
          <p>
            Your audits are linked to your browser by a private cookie, and only that browser can open them. Clearing your
            browser&apos;s cookies removes your access but not the saved audits, so use “Delete my data” first. If you&apos;ve
            already lost access, email{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className="text-indigo-600 underline underline-offset-2">
              {CONTACT_EMAIL}
            </a>{" "}
            with the website you audited.
          </p>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Cookies</h2>
        <p>
          MarCo uses only necessary cookies: {accounts ? "your sign-in session, " : ""}the private snapshot token described above,
          and counters for the free limits. No advertising or tracking cookies.
        </p>
      </section>
    </>
  );
}
