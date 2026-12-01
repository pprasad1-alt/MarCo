import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ClipboardCheck, Lightbulb } from "lucide-react";
import { PageBand } from "@/components/marco/page-band";
import { Button } from "@/components/ui/button";
import { CHECKLIST, CHECKLIST_INTRO, CHECKLIST_TITLE } from "@/lib/checklist";
import { SITE_NAME, siteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: `${CHECKLIST_TITLE} · MarCo`,
  description: CHECKLIST_INTRO,
  alternates: { canonical: "/ai-visibility-checklist" },
};

/** Article structured data (escaped for a script tag). Built from fixed text only. */
function jsonLd(): string {
  const base = siteUrl();
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Article",
    headline: CHECKLIST_TITLE,
    description: CHECKLIST_INTRO,
    url: `${base}/ai-visibility-checklist`,
    author: { "@type": "Organization", name: SITE_NAME, url: base },
    publisher: { "@type": "Organization", name: SITE_NAME, url: base },
  }).replace(/</g, "\\u003c");
}

export default function ChecklistPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageBand inner="max-w-3xl" icon={ClipboardCheck} eyebrow="Guide" title={CHECKLIST_TITLE}>
        <p className="text-lg text-slate-700">{CHECKLIST_INTRO}</p>
      </PageBand>

      <nav aria-label="Checklist steps" className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-sm font-semibold tracking-wide text-slate-600 uppercase">The 9 steps</h2>
        <ol className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          {CHECKLIST.map((item, i) => (
            <li key={item.id}>
              <a href={`#${item.id}`} className="text-indigo-700">
                {i + 1}. {item.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <ol className="space-y-5">
        {CHECKLIST.map((item, i) => (
          <li key={item.id} id={item.id} className="reveal scroll-mt-24 space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <h2 className="flex items-start gap-3 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 font-mono text-base font-bold text-white">
                {i + 1}
              </span>
              <span className="pt-0.5">{item.title}</span>
            </h2>
            <p className="text-slate-700">{item.why}</p>
            <ul className="space-y-2">
              {item.how.map((h) => (
                <li key={h} className="flex items-start gap-2.5 text-slate-700">
                  <span className="mt-2 size-1.5 shrink-0 rounded-full bg-indigo-500" aria-hidden="true" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
            {item.example && (
              <p className="flex items-start gap-2.5 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4 text-sm text-slate-700">
                <Lightbulb className="mt-0.5 size-4 shrink-0 text-indigo-600" aria-hidden="true" />
                <span>
                  <span className="font-semibold text-slate-900">From MarCo&apos;s data: </span>
                  {item.example}
                </span>
              </p>
            )}
          </li>
        ))}
      </ol>

      <section aria-labelledby="checklist-cta" className="space-y-4 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-6 shadow-sm sm:p-8">
        <h2 id="checklist-cta" className="text-2xl font-semibold tracking-tight text-slate-900">
          See where you stand first
        </h2>
        <p className="text-slate-700">
          MarCo&apos;s free snapshot asks Gemini 5 buyer questions and shows what it gets right, wrong or leaves out, so
          you know which of these steps matters most for you.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link href="/#snapshot-form">
              Run a free snapshot
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </section>

      {/* Structured data for search engines and AI assistants. Built from fixed text, never user input. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd() }} />
    </div>
  );
}
