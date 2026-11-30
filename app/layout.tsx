import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { DebugLinks } from "@/components/marco/debug-links";
import { LiveModeBanner } from "@/components/marco/live-mode";
import { Logo } from "@/components/marco/logo";
import { UserNav } from "@/components/marco/user-nav";
import "./globals.css";
import { SITE_DESCRIPTION, SITE_NAME, siteUrl } from "@/lib/site";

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
  title: { default: "MarCo: see how AI describes your company", template: "%s" },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: { type: "website", siteName: SITE_NAME, title: "MarCo: see how AI describes your company", description: SITE_DESCRIPTION, url: "/" },
  twitter: { card: "summary_large_image", title: "MarCo: see how AI describes your company", description: SITE_DESCRIPTION },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        {/* Mode is read on the server per request; only the label goes to the page, never keys. */}
        <Suspense fallback={<div className="h-[37px] border-b bg-slate-50" aria-hidden="true" />}>
          <LiveModeBanner />
        </Suspense>
        <header className="border-b">
          <div className="mx-auto flex max-w-[960px] items-center justify-between px-4 py-4 sm:px-6">
            <Link href="/" aria-label="MarCo home">
              <Logo />
            </Link>
            <nav aria-label="Main" className="flex items-center gap-5 text-sm">
              {/* Plain link (no prefetch): opening it may start a sample run. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a redirect, not prefetched */}
              <a href="/sample" className="font-medium text-slate-600 hover:text-indigo-600">
                Sample report
              </a>
              <Link href="/pricing" className="font-medium text-slate-600 hover:text-indigo-600">
                Pricing
              </Link>
              <Suspense fallback={<span className="w-14" aria-hidden="true" />}>
                <UserNav />
              </Suspense>
            </nav>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[960px] flex-1 px-4 py-10 sm:px-6">{children}</main>
        <footer className="border-t">
          <div className="mx-auto flex max-w-[960px] flex-col gap-2 px-4 py-6 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <span>
              MarCo prototype · AI answers are samples, and improvements are not guaranteed. ·{" "}
              <Link href="/privacy" className="hover:text-indigo-600">
                Privacy
              </Link>{" "}
              ·{" "}
              <Link href="/terms" className="hover:text-indigo-600">
                Terms
              </Link>
            </span>
            <Suspense>
              <DebugLinks />
            </Suspense>
          </div>
        </footer>
      </body>
    </html>
  );
}
