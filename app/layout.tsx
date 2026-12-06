import type { Metadata } from "next";
import { PrintExpand } from "@/components/marco/print-expand";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { SiteFooter } from "@/components/marco/site-footer";
import { LiveModeBanner } from "@/components/marco/live-mode";
import { Logo } from "@/components/marco/logo";
import { UserNav } from "@/components/marco/user-nav";
import "./globals.css";
import { HOME_TITLE, SITE_DESCRIPTION, SITE_NAME, siteUrl } from "@/lib/site";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: HOME_TITLE, template: "%s" },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: { type: "website", siteName: SITE_NAME, title: HOME_TITLE, description: SITE_DESCRIPTION, url: "/" },
  twitter: { card: "summary_large_image", title: HOME_TITLE, description: SITE_DESCRIPTION },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        {/* Mode is read on the server per request; only the label goes to the page, never keys. */}
        <Suspense fallback={null}>
          <LiveModeBanner />
        </Suspense>
        <header className="site-header sticky top-0 z-30 h-16 border-b border-slate-200 bg-white/95 backdrop-blur print:static">
          <div className="mx-auto flex h-full max-w-[960px] items-center justify-between gap-4 px-4 sm:px-6">
            <Link href="/" aria-label="MarCo home" className="rounded-lg">
              <Logo />
            </Link>
            <nav aria-label="Main" className="flex items-center gap-1 text-sm sm:gap-2">
              {/* Plain link (no prefetch): opening it may start a sample run. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a redirect, not prefetched */}
              <a href="/sample" className="site-nav-link rounded-lg px-2.5 py-2 font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900">
                <span className="sm:hidden">Sample</span>
                <span className="hidden sm:inline">Sample report</span>
              </a>
              {/* On phones, Pricing is in the footer, so the header has room for the snapshot button. */}
              <Link href="/pricing" className="site-nav-link hidden rounded-lg px-2.5 py-2 font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 sm:inline-flex">
                Pricing
              </Link>
              {/* Every page but the landing page (which has the form itself): a quick way to start a snapshot. */}
              <Link
                href="/#snapshot-form"
                className="site-cta ml-1 inline-flex h-9 items-center rounded-lg bg-indigo-600 px-3 font-medium text-white shadow-sm transition-colors hover:bg-indigo-700"
              >
                Free snapshot
              </Link>
              <Suspense fallback={<span className="w-14" aria-hidden="true" />}>
                <UserNav />
              </Suspense>
            </nav>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[960px] flex-1 px-4 py-10 sm:px-6">{children}</main>
        <PrintExpand />
        <SiteFooter />
      </body>
    </html>
  );
}
