import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { Suspense } from "react";
import {
  ArrowRight,
  Ban,
  ChevronDown,
  CircleHelp,
  CircleCheck,
  FileSearch,
  FlaskConical,
  ListOrdered,
  Link2,
  Lock,
  MessagesSquare,
  Minus,
  Scale,
  Route,
  ShieldCheck,
  Sparkles,
  TrendingDown,
} from "lucide-react";
import { FindingBadge } from "@/components/marco/finding-badge";
import { AccountsAware, MockOnly } from "@/components/marco/live-mode";
import { OutcomeBadge } from "@/components/marco/outcome-badge";
import { SectionHeading } from "@/components/marco/section-heading";
import { TrackView } from "@/components/marco/track-view";
import { UrlForm } from "@/components/marco/url-form";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { landingData, type LandingExample, type LandingProof } from "@/lib/landing";
import { TAGLINE, HOME_TITLE, AUDIENCE, faq, freeOffer, JOURNEY_STRIP, SITE_DESCRIPTION, SITE_NAME, siteUrl, WHY_NOW, WONT_DO } from "@/lib/site";

const STEPS = [
  {
    icon: FileSearch,
    title: "We read your website",
    body: "MarCo pulls the key facts about your product from your public pages.",
  },
  {
    icon: MessagesSquare,
    title: "We ask AI your buyers' questions",
    body: "Five questions a buyer might ask Gemini, written for your market: three that don't name you, and two about your company.",
  },
  {
    icon: ShieldCheck,
    title: "You see what to improve",
    body: "Each finding shows the AI's exact words, its sources and why it matters. MarCo also checks whether AI tools can read your site, and whether your own pages answer your buyers' questions.",
  },
];

const COMPARISON: { you: string; marco: string }[] = [
  { you: "One answer, to one question.", marco: "Repeated buyer questions, including ones that don't name you." },
  { you: "No check against what's true.", marco: "Every claim checked against facts from your website." },
  { you: "Generic advice.", marco: "A specific fix, with where to make it and why." },
  { you: "Copy in a chatbot's voice.", marco: "Drafts in your brand voice, using only facts you confirmed." },
];

/** A full-width band; tone alternates between white and slate-50 down the page. */
function Band({ tone = "white", children, className = "", labelledBy }: { tone?: "white" | "slate" | "navy"; children: ReactNode; className?: string; labelledBy?: string }) {
  const bg = tone === "slate" ? "bg-slate-50 border-y border-slate-200" : tone === "navy" ? "navy-glow text-white" : "bg-white";
  return (
    <section aria-labelledby={labelledBy} className={`full-bleed ${bg} ${className}`}>
      <div className="mx-auto max-w-[960px] px-4 py-16 sm:px-6 sm:py-20">{children}</div>
    </section>
  );
}

/** The real Tally finding, styled as an app window. Every value comes from the Tally sample. */
function ExampleCard({ example }: { example: LandingExample }) {
  return (
    <figure aria-label={`Real example: how ${example.assistant} described ${example.company}`} className="reveal overflow-hidden rounded-2xl bg-white text-slate-900 shadow-2xl ring-1 shadow-indigo-950/40 ring-white/10">
      <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
        <span className="flex gap-1.5" aria-hidden="true">
          <span className="size-2.5 rounded-full bg-slate-300" />
          <span className="size-2.5 rounded-full bg-slate-300" />
          <span className="size-2.5 rounded-full bg-slate-300" />
        </span>
        <span className="ml-2 truncate text-xs font-medium text-slate-600">
          Real AI answer · collected {example.collectedOn}
        </span>
      </div>
      <div className="space-y-4 p-5 sm:p-6">
        <FindingBadge kind="brand_confusion" potential />
        <p className="text-lg leading-snug font-semibold">
          {example.assistant} describes a different &lsquo;{example.company}&rsquo; when asked about {example.company}&apos;s
          features
        </p>
        <blockquote className="rounded-xl border border-orange-200 border-l-4 border-l-orange-500 bg-orange-50/70 px-4 py-3 text-sm text-slate-800">
          {/* The answer starts with its own quotation mark, so no extra quotes are added. */}
          {example.quote}
        </blockquote>
        <p className="text-sm text-slate-600">
          Seen in the {example.assistant} app and in MarCo&apos;s own {example.assistant} check.
          {example.others.length > 0 && <> {example.others.join(" and ")} described the form builder.</>}
        </p>
        {example.fact && (
          <p className="text-sm text-slate-600">
            <span className="font-medium text-slate-800">Fact from {example.fact.host}:</span> {example.fact.value}
          </p>
        )}
        <div className="space-y-2 border-t border-slate-200 pt-4">
          <OutcomeBadge outcome="investigate" />
          <p className="flex items-start gap-1.5 text-sm text-slate-700">
            <ArrowRight className="mt-0.5 size-4 shrink-0 text-indigo-600" aria-hidden="true" />
            Make &lsquo;{example.company}, the online form builder&rsquo; explicit on the homepage and About page, and add
            Organization structured data.
          </p>
        </div>
        <Link
          href="/sample/tally"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 underline-offset-4 hover:underline"
        >
          See the full {example.company} report
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </figure>
  );
}

function ProofStrip({ proof, company }: { proof: LandingProof; company: string }) {
  const items: { value: ReactNode; label: string }[] = [
    { value: proof.assistants, label: "AI assistants checked" },
    { value: proof.answers, label: "AI answers read" },
    { value: proof.mixUps, label: proof.mixUps === 1 ? "brand mix-up found" : "brand mix-ups found" },
    {
      value: (
        <>
          {proof.namedUnprompted}
          {/* "of" in the normal font, so "3 of 3" stays tight. */}
          <span className="font-sans text-2xl font-medium text-slate-500"> of </span>
          {proof.assistants}
        </>
      ),
      label: `assistants named ${company} without being asked`,
    },
  ];
  return (
    <div className="space-y-8">
      <p className="text-center text-sm font-medium text-slate-600">
        From our {company} sample report: ChatGPT, Claude and Gemini, collected by hand
      </p>
      <ul className="grid grid-cols-2 gap-y-8 sm:grid-cols-4 sm:gap-y-0">
        {items.map(({ value, label }, i) => (
          <li
            key={label}
            className={cn(
              "reveal space-y-1.5 px-4 text-center sm:px-6",
              // Thin vertical dividers between stats: every column after the first in a row.
              i % 2 === 1 && "border-l border-slate-200",
              i === 2 && "sm:border-l sm:border-slate-200",
            )}
          >
            <p className="font-mono text-4xl font-bold tracking-tight text-slate-900">{value}</p>
            <p className="text-sm text-slate-600">{label}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const metadata: Metadata = {
  title: HOME_TITLE,
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
};

/** Organization, SoftwareApplication and FAQPage structured data (escaped for a script tag). */
function jsonLd(accounts: boolean): string {
  const base = siteUrl();
  const data = [
    { "@context": "https://schema.org", "@type": "Organization", name: SITE_NAME, slogan: TAGLINE, url: base, logo: `${base}/brand/marco-mark@2x.png`, description: SITE_DESCRIPTION },
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: SITE_NAME,
      url: base,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      description: SITE_DESCRIPTION,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD", description: freeOffer(accounts) },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faq(accounts).map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export default function Home() {
  const data = landingData();
  return (
    // Marks the page for the transparent header. Next.js keeps a page hidden (display: none) after you
    // leave it, so the header rule in globals.css ignores a hidden one.
    <div data-dark-header>
      <TrackView name="landing_viewed" />

      {/* Hero */}
      <section aria-labelledby="hero-title" className="full-bleed navy-glow -mt-[6.5rem] pt-16 text-white">
        <div className="mx-auto grid max-w-[960px] items-center gap-12 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1.05fr_1fr]">
          <div className="space-y-7">
            <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-sm font-medium text-indigo-100">
              <Sparkles className="size-4" aria-hidden="true" />
              AI brand visibility for B2B SaaS
            </p>
            <div className="space-y-5">
              <h1 id="hero-title" className="text-[40px] leading-[1.05] font-semibold tracking-[-0.03em] text-balance sm:text-5xl lg:text-[56px]">
                See what AI says about you. <span className="text-indigo-300">Fix what&apos;s wrong.</span>
              </h1>
              <p className="max-w-xl text-lg text-slate-300">
                MarCo asks AI assistants the questions your buyers ask, then shows what they get right, what they get
                wrong and what they leave out.
              </p>
            </div>
            <div id="snapshot-form" className="max-w-xl scroll-mt-24 space-y-3">
              <UrlForm tone="dark" />
              <p className="flex items-center gap-1.5 text-sm text-slate-300">
                <Lock className="size-3.5 shrink-0" aria-hidden="true" />
                We only read your public website.
              </p>
              <Suspense>
                <MockOnly>
                  <p className="flex items-start gap-1.5 text-sm text-slate-300">
                    <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    Mock mode: any address you enter shows the same sample data.
                  </p>
                </MockOnly>
              </Suspense>
            </div>
            <p className="text-sm text-slate-300">
              Not ready to try your own site? {/* Plain link (no prefetch): opening it may start a sample run. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a redirect, not prefetched */}
              <a href="/sample" className="font-semibold text-white underline underline-offset-4 hover:text-indigo-200">
                See a sample report
              </a>
              .
            </p>
          </div>
          {data?.example && (
            <div className="relative">
              {/* A soft indigo glow behind the card (decoration). */}
              <div aria-hidden="true" className="absolute -inset-y-6 inset-x-0 rounded-[2.5rem] bg-indigo-500/30 blur-3xl sm:-inset-6" />
              <div className="relative">
                <ExampleCard example={data.example} />
              </div>
            </div>
          )}
        </div>
      </section>

      <section aria-label="Who MarCo is for" className="full-bleed border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-[960px] space-y-4 px-4 py-10 text-center sm:px-6">
          <p className="text-lg font-semibold text-balance text-slate-900 sm:text-xl">{AUDIENCE}</p>
          <p className="mx-auto max-w-3xl text-slate-600">
            <span className="mr-1.5 inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold tracking-wide text-indigo-700 uppercase">
              <TrendingDown className="size-3.5" aria-hidden="true" />
              Why now
            </span>
            {WHY_NOW.text}{" "}
            <a href={WHY_NOW.url} target="_blank" rel="noopener noreferrer" className="font-medium text-indigo-700">
              Source: {WHY_NOW.source}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </p>
        </div>
      </section>

      {data && (
        <Band tone="slate">
          <ProofStrip proof={data.proof} company={data.example?.company ?? "Tally"} />
        </Band>
      )}

      <Band labelledBy="how-it-works">
        <div className="space-y-10">
          <SectionHeading id="how-it-works" icon={ListOrdered} description="A free snapshot usually takes a few minutes. Nothing is published for you, ever.">
            How it works
          </SectionHeading>
          <ol className="relative grid gap-5 md:grid-cols-3">
            {/* The line that joins the steps (decoration). */}
            <span aria-hidden="true" className="absolute top-7 right-[16%] left-[16%] hidden h-px bg-indigo-200 md:block" />
            {STEPS.map(({ icon: Icon, title, body }, i) => (
              <li key={title} className="reveal card-lift relative space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex items-center gap-3">
                  <span className="relative inline-flex size-10 items-center justify-center rounded-full bg-indigo-600 font-mono text-base font-bold text-white ring-4 ring-slate-50">
                    {i + 1}
                  </span>
                  <Icon className="size-5 text-indigo-600" aria-hidden="true" />
                </div>
                <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
                <p className="text-slate-600">{body}</p>
              </li>
            ))}
          </ol>
          <div className="reveal space-y-4 rounded-2xl border border-indigo-100 bg-indigo-50/50 p-6">
            <h3 className="flex items-center gap-2 font-semibold text-slate-900">
              <Route className="size-5 text-indigo-600" aria-hidden="true" />
              From snapshot to fix
            </h3>
            <ol className="flex flex-col gap-3 md:flex-row md:items-center md:gap-2">
              {JOURNEY_STRIP.map((step, i) => (
                <li key={step} className="flex items-center gap-2 md:flex-1">
                  <span className="flex flex-1 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-800 shadow-sm">
                    <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 font-mono text-xs font-bold text-indigo-700">
                      {i + 1}
                    </span>
                    {step}
                  </span>
                  {i < JOURNEY_STRIP.length - 1 && <ArrowRight className="hidden size-4 shrink-0 text-indigo-400 md:block" aria-hidden="true" />}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </Band>

      <Band tone="slate" labelledBy="compare">
        <div className="space-y-10">
          <SectionHeading id="compare" icon={Scale}>
            Asking ChatGPT yourself vs. MarCo
          </SectionHeading>
          <div className="reveal overflow-hidden rounded-2xl border border-slate-200 shadow-sm">
            <div className="hidden grid-cols-2 bg-slate-50 text-sm font-semibold text-slate-700 md:grid" aria-hidden="true">
              <p className="px-6 py-3">Asking ChatGPT yourself</p>
              <p className="border-l border-slate-200 px-6 py-3 text-indigo-700">MarCo</p>
            </div>
            <ul>
              {COMPARISON.map((row) => (
                <li key={row.you} className="grid border-t border-slate-200 first:border-t-0 md:grid-cols-2 md:first:border-t">
                  <p className="flex items-start gap-3 px-6 py-5 text-slate-600">
                    <Minus className="mt-1 size-4 shrink-0 text-slate-500" aria-hidden="true" />
                    <span>
                      <span className="sr-only">Asking ChatGPT yourself: </span>
                      <span className="block text-xs font-semibold tracking-wide text-slate-500 uppercase md:hidden" aria-hidden="true">
                        Asking ChatGPT yourself
                      </span>
                      {row.you}
                    </span>
                  </p>
                  <p className="flex items-start gap-3 border-t border-slate-200 bg-indigo-50/40 px-6 py-5 font-medium text-slate-900 md:border-t-0 md:border-l">
                    <CircleCheck className="mt-0.5 size-5 shrink-0 text-indigo-600" aria-hidden="true" />
                    <span>
                      <span className="sr-only">MarCo: </span>
                      <span className="block text-xs font-semibold tracking-wide text-indigo-700 uppercase md:hidden" aria-hidden="true">
                        MarCo
                      </span>
                      {row.marco}
                    </span>
                  </p>
                </li>
              ))}
            </ul>
          </div>
          <div className="reveal space-y-3">
            <h3 className="flex items-center gap-2 font-semibold text-slate-900">
              <ShieldCheck className="size-5 text-indigo-600" aria-hidden="true" />
              What MarCo won&apos;t do
            </h3>
            <ul className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-3">
              {WONT_DO.map((line, i) => {
                const Icon = i === WONT_DO.length - 1 ? Link2 : Ban;
                return (
                <li key={line} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 shadow-sm">
                  <Icon className="size-4 shrink-0 text-indigo-600" aria-hidden="true" />
                  {line}
                </li>
                );
              })}
            </ul>
          </div>
        </div>
      </Band>

      <Band labelledBy="faq">
        <div className="space-y-10">
          <SectionHeading id="faq" icon={CircleHelp}>
            Questions founders ask
          </SectionHeading>
          <p className="text-slate-600">
            Want to start on your own?{" "}
            <Link href="/ai-visibility-checklist" className="font-medium text-indigo-700">
              Read the AI visibility checklist
            </Link>
            .
          </p>
          <div className="reveal divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {/* The account wording follows MARCO_ACCOUNTS, read at request time (see AccountsAware and lib/site.ts faq). */}
            <Suspense>
              <AccountsAware>
                {(accounts) =>
                  faq(accounts).map((f) => (
                    <details key={f.q} className="group p-5 sm:p-6">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium text-slate-900 [&::-webkit-details-marker]:hidden">
                        <h3>{f.q}</h3>
                        <ChevronDown className="size-5 shrink-0 text-slate-500 transition-transform group-open:rotate-180" aria-hidden="true" />
                      </summary>
                      <p className="mt-3 text-slate-600">
                        {f.a}
                        {f.link && (
                          <>
                            {" "}
                            <Link href={f.link.href} className="font-medium text-indigo-700">
                              {f.link.label}
                            </Link>
                            .
                          </>
                        )}
                      </p>
                    </details>
                  ))
                }
              </AccountsAware>
            </Suspense>
          </div>
        </div>
      </Band>

      <section aria-labelledby="cta" className="full-bleed navy-glow -mb-10 text-white">
        <div className="mx-auto flex max-w-[960px] flex-col items-start gap-6 px-4 py-16 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div className="space-y-2">
            <h2 id="cta" className="text-[28px] font-semibold tracking-tight">
              See what AI tells your buyers about you
            </h2>
            <p className="text-slate-300">Free snapshot: 5 buyer questions, every answer checked against your website.</p>
          </div>
          <Button asChild size="lg" className="h-11 bg-white px-5 text-slate-900 hover:bg-indigo-50">
            <a href="#snapshot-form">
              Run a free snapshot
              <ArrowRight aria-hidden="true" />
            </a>
          </Button>
        </div>
      </section>

      {/* Structured data for search engines and AI assistants. Built from fixed text, never user input. */}
      <Suspense>
        <AccountsAware>
          {(accounts) => <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(accounts) }} />}
        </AccountsAware>
      </Suspense>
    </div>
  );
}
