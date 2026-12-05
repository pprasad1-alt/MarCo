import { CircleCheck, Fingerprint, Shuffle } from "lucide-react";
import { EvidenceQuote } from "@/components/marco/evidence-quote";
import { InfoTip } from "@/components/marco/info-tip";
import { SectionHeading } from "@/components/marco/section-heading";
import { CLARITY_RISK_LABELS, clarityRecommendation, claritySummary } from "@/lib/clarity";
import type { Brand, ClarityReport, CrawlReport } from "@/lib/types";
import { cn } from "@/lib/utils";

const RISK_STYLE = {
  low: { icon: CircleCheck, badge: "border-emerald-200 bg-emerald-50 text-emerald-800", edge: "border-l-emerald-500" },
  medium: { icon: Shuffle, badge: "border-orange-200 bg-orange-50 text-orange-800", edge: "border-l-orange-500" },
  high: { icon: Shuffle, badge: "border-orange-300 bg-orange-100 text-orange-900", edge: "border-l-orange-600" },
} as const;

/** Whether the snapshot's site check found Organization structured data on the homepage (null = not checked). */
export function homepageHasOrganization(crawl: CrawlReport | undefined): boolean | null {
  if (!crawl) return null;
  const home = crawl.pages.find((p) => {
    try {
      return new URL(p.url).pathname === "/";
    } catch {
      return false;
    }
  });
  if (!home) return null;
  return home.structuredTypes.some((t) => /^(Organization|Corporation|LocalBusiness)$/i.test(t));
}

/** "Is your brand name clear to AI?" on the deep report: two questions, asked once each. */
export function ClaritySection({ report, brand, hasOrganizationData }: { report: ClarityReport | undefined; brand: Pick<Brand, "name" | "category">; hasOrganizationData: boolean | null }) {
  if (!report || !report.risk) return null;
  const style = RISK_STYLE[report.risk];
  const Icon = style.icon;
  const rec = clarityRecommendation(report, brand, hasOrganizationData);
  return (
    <section aria-labelledby="clarity" className="space-y-4">
      <SectionHeading
        id="clarity"
        icon={Fingerprint}
        aside={
          <InfoTip label="How this check works">
            MarCo asked two extra questions once each: the brand name alone, then the name with your category. It checks by fixed
            rules whether each answer describes your company (your website or your category), names other products that contain
            your name, or says the name could mean several things. It is a potential risk, never an error about your company.
          </InfoTip>
        }
      >
        Is your brand name clear to AI?
      </SectionHeading>
      <div className={cn("space-y-4 rounded-2xl border border-l-4 border-slate-200 bg-white p-5 shadow-sm sm:p-6", style.edge)}>
        <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm font-medium", style.badge)}>
          <Icon className="size-4" aria-hidden="true" />
          {CLARITY_RISK_LABELS[report.risk]}
        </span>
        <p className="text-slate-800">{claritySummary(report, brand.name)}</p>
        <div className="grid gap-4 md:grid-cols-2">
          {report.answers.map((a) => (
            <EvidenceQuote key={a.kind} quote={a.answer} attribution={`Answer to: ${a.question}`} sources={a.citations} formatted />
          ))}
        </div>
        <div className="space-y-2 rounded-xl bg-slate-50 p-4">
          <h3 className="font-semibold text-slate-900">{rec.heading}</h3>
          {rec.outcome === "no_correction" && <p className="text-sm text-slate-700">AI already tells your company apart. These steps keep it that way.</p>}
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
            {rec.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
