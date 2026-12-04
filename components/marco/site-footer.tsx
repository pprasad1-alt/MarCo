import Link from "next/link";
import { Suspense } from "react";
import { DebugLinks } from "@/components/marco/debug-links";
import { Logo } from "@/components/marco/logo";
import { TAGLINE } from "@/lib/site";

const LINK = "text-slate-600 transition-colors hover:text-indigo-700";

/** Site footer: what MarCo is, product and legal links, and the short "samples, not guarantees" line. */
export function SiteFooter() {
  return (
    <footer className="border-t border-slate-200 bg-slate-50">
      <div className="mx-auto grid max-w-[960px] gap-8 px-4 py-10 text-sm sm:grid-cols-[1.6fr_1fr_1fr] sm:px-6">
        <div className="space-y-3">
          <Link href="/" aria-label="MarCo home" className="inline-flex rounded-lg">
            <Logo />
          </Link>
          <p className="max-w-xs text-slate-600">
            {TAGLINE}
          </p>
        </div>
        <nav aria-label="Product" className="space-y-3">
          <h2 className="font-semibold text-slate-900">Product</h2>
          <ul className="space-y-2">
            <li>
              <Link href="/" className={LINK}>
                Free snapshot
              </Link>
            </li>
            <li>
              {/* Plain link (no prefetch): opening it may start a sample run. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a redirect, not prefetched */}
              <a href="/sample" className={LINK}>
                Sample report
              </a>
            </li>
            <li>
              <Link href="/pricing" className={LINK}>
                Pricing
              </Link>
            </li>
            <li>
              <Link href="/ai-visibility-checklist" className={LINK}>
                AI visibility checklist
              </Link>
            </li>
          </ul>
        </nav>
        <nav aria-label="Company" className="space-y-3">
          <h2 className="font-semibold text-slate-900">Company</h2>
          <ul className="space-y-2">
            <li>
              <Link href="/about" className={LINK}>
                About
              </Link>
            </li>
            <li>
              <Link href="/privacy" className={LINK}>
                Privacy
              </Link>
            </li>
            <li>
              <Link href="/terms" className={LINK}>
                Terms
              </Link>
            </li>
          </ul>
        </nav>
      </div>
      <div className="border-t border-slate-200">
        <div className="mx-auto flex max-w-[960px] flex-col gap-2 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>MarCo uses AI services to read public website content. Results are samples, not guarantees.</p>
          <Suspense>
            <DebugLinks />
          </Suspense>
        </div>
      </div>
    </footer>
  );
}
