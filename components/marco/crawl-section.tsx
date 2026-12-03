import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, Ban, CircleCheck, CircleHelp, CircleMinus, CornerDownRight, FileCode2, ScanSearch, TriangleAlert } from "lucide-react";
import { InfoTip } from "@/components/marco/info-tip";
import { SectionHeading } from "@/components/marco/section-heading";
import { AI_CRAWLERS, crawlSummary } from "@/lib/crawl";
import type { CrawlReport, CrawlStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

type Tone = "good" | "bad" | "warn" | "neutral";
const TONES: Record<Tone, string> = {
  good: "border-emerald-200 bg-emerald-50 text-emerald-800",
  bad: "border-rose-200 bg-rose-50 text-rose-800",
  warn: "border-amber-200 bg-amber-50 text-amber-900",
  neutral: "border-slate-200 bg-slate-50 text-slate-700",
};

/** A status as icon + text + colour (colour is never the only signal). */
function Chip({ icon: Icon, tone, children }: { icon: LucideIcon; tone: Tone; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm font-medium whitespace-nowrap", TONES[tone])}>
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {children}
    </span>
  );
}

const STATUS: Record<CrawlStatus, { icon: LucideIcon; tone: Tone; label: string }> = {
  allowed: { icon: CircleCheck, tone: "good", label: "Allowed" },
  blocked: { icon: Ban, tone: "bad", label: "Blocked" },
  partly_blocked: { icon: TriangleAlert, tone: "warn", label: "Partly blocked" },
  present: { icon: CircleCheck, tone: "good", label: "Present" },
  missing: { icon: CircleMinus, tone: "warn", label: "Missing" },
  unknown: { icon: CircleHelp, tone: "neutral", label: "Couldn't be checked" },
};

function StatusChip({ status, missingLabel }: { status: CrawlStatus; missingLabel?: string }) {
  const s = STATUS[status];
  if (status === "missing" && missingLabel) {
    return (
      <Chip icon={CircleMinus} tone="neutral">
        {missingLabel}
      </Chip>
    );
  }
  return (
    <Chip icon={s.icon} tone={s.tone}>
      {s.label}
    </Chip>
  );
}

const pathOf = (url: string) => {
  try {
    const u = new URL(url);
    return u.pathname + u.search || "/";
  } catch {
    return url;
  }
};

function PageChips({ page }: { page: CrawlReport["pages"][number] }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {page.reach === "loads" && (
        <Chip icon={CircleCheck} tone="good">
          Loads
        </Chip>
      )}
      {page.reach === "redirected" && (
        <Chip icon={CornerDownRight} tone="neutral">
          Redirects{page.finalUrl ? ` to ${pathOf(page.finalUrl)}` : ""}
        </Chip>
      )}
      {page.reach === "error" && (
        <Chip icon={Ban} tone="bad">
          Doesn&apos;t load{page.httpStatus ? ` (error ${page.httpStatus})` : ""}
        </Chip>
      )}
      {page.reach === "unknown" && (
        <Chip icon={CircleHelp} tone="neutral">
          Couldn&apos;t be checked
        </Chip>
      )}
      {page.noindex && (
        <Chip icon={Ban} tone="bad">
          Marked noindex
        </Chip>
      )}
      {page.needsScripts && (
        <Chip icon={TriangleAlert} tone="warn">
          Key text needs scripts
        </Chip>
      )}
    </span>
  );
}

/**
 * "Can AI tools read your site?": plain checks of the company's own website (lib/crawl.ts).
 * Separate from the AI-answer findings and never counted in the scorecard. Factual wording only.
 */
export function CrawlSection({ report }: { report: CrawlReport | undefined }) {
  if (!report) return null;
  const sum = crawlSummary(report);
  const byToken = new Map(report.robots.crawlers.map((c) => [c.token, c]));
  const home = report.pages[0];
  const host = new URL(report.site).hostname;
  return (
    <section aria-labelledby="crawl" className="space-y-5">
      <SectionHeading
        id="crawl"
        icon={ScanSearch}
        aside={
          <InfoTip label="About these checks">
            Plain checks of your public website, done without AI. They&apos;re separate from the AI answers above and
            aren&apos;t counted in the scorecard.
          </InfoTip>
        }
      >
        Can AI tools read your site?
      </SectionHeading>

      <ul className="flex flex-wrap gap-2 text-sm">
        <li className="rounded-full border border-slate-200 bg-white px-3 py-1 text-slate-700">
          <span className="font-mono font-semibold text-slate-900">{sum.allowed}</span> of{" "}
          <span className="font-mono">{sum.crawlers}</span> AI crawlers allowed by robots.txt
        </li>
        <li className="rounded-full border border-slate-200 bg-white px-3 py-1 text-slate-700">
          <span className="font-mono font-semibold text-slate-900">{sum.readable}</span> of <span className="font-mono">{sum.pages}</span>{" "}
          key pages readable
        </li>
        <li className="rounded-full border border-slate-200 bg-white px-3 py-1 text-slate-700">
          Organization data: {sum.organization ? "found" : "not found"}
        </li>
      </ul>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h3 className="font-semibold text-slate-900">AI crawlers in robots.txt</h3>
          <p className="text-sm text-slate-600">
            {report.robots.file === "found"
              ? `Rules read from ${host}/robots.txt for your homepage and key pages.`
              : report.robots.file === "missing"
                ? `${host} has no robots.txt, so nothing is blocked there.`
                : `${host}/robots.txt couldn't be read.`}
          </p>
          <ul className="divide-y divide-slate-100">
            {AI_CRAWLERS.map((c) => {
              const r = byToken.get(c.token);
              if (!r) return null;
              return (
                <li key={c.token} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span className="font-mono text-sm font-semibold text-slate-900">{c.token}</span>
                      <span className="text-sm text-slate-600">· {c.company}</span>
                      <InfoTip label={`What ${c.token} does`}>{c.purpose}</InfoTip>
                    </span>
                    {r.status === "partly_blocked" && r.blockedPaths.length > 0 && (
                      <span className="block text-sm text-slate-600">Blocked on: {r.blockedPaths.join(", ")}</span>
                    )}
                  </span>
                  <StatusChip status={r.status} />
                </li>
              );
            })}
          </ul>
        </div>

        <div className="space-y-5">
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h3 className="font-semibold text-slate-900">Your key pages</h3>
            <ul className="divide-y divide-slate-100">
              {report.pages.map((p) => (
                <li key={p.url} className="space-y-1.5 py-2.5">
                  <span className="block font-mono text-sm break-all text-slate-900">{pathOf(p.url)}</span>
                  <PageChips page={p} />
                  {p.structuredTypes.length > 0 && (
                    <span className="flex items-start gap-1.5 text-sm text-slate-600">
                      <FileCode2 className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden="true" />
                      Structured data: {p.structuredTypes.join(", ")}
                    </span>
                  )}
                  {p.structuredInvalid > 0 && (
                    <span className="block text-sm text-rose-700">
                      {p.structuredInvalid} structured data {p.structuredInvalid === 1 ? "block" : "blocks"} couldn&apos;t be read
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {home && home.structuredTypes.length === 0 && home.reach !== "unknown" && (
              <p className="text-sm text-slate-600">Your homepage has no structured data, such as an Organization block.</p>
            )}
          </div>

          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h3 className="font-semibold text-slate-900">Other files</h3>
            <ul className="divide-y divide-slate-100">
              <li className="flex items-center justify-between gap-2 py-2.5">
                <span className="font-mono text-sm text-slate-900">sitemap.xml</span>
                <StatusChip status={report.sitemap} />
              </li>
              <li className="flex items-center justify-between gap-2 py-2.5">
                <span className="flex items-center gap-1.5">
                  <span className="font-mono text-sm text-slate-900">llms.txt</span>
                  <InfoTip label="About llms.txt">An optional, newer file that summarises a site for AI tools. Not every AI tool reads it.</InfoTip>
                </span>
                <StatusChip status={report.llmsTxt} missingLabel="Not present" />
              </li>
            </ul>
          </div>
        </div>
      </div>

      <p className="flex items-start gap-2 text-sm text-slate-600">
        <CircleHelp className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden="true" />
        <span>
          Some sites also block AI tools at their firewall or hosting provider. MarCo can&apos;t see that from outside.{" "}
          <Link href="/ai-visibility-checklist#robots" className="inline-flex items-center gap-1 font-medium text-indigo-700">
            How to fix these
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </span>
      </p>
    </section>
  );
}
