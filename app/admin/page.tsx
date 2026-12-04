import type { Metadata } from "next";
import { LayoutDashboard } from "lucide-react";
import { PageBand } from "@/components/marco/page-band";
import Link from "next/link";
import { connection } from "next/server";
import { LocalDate } from "@/components/marco/local-date";
import { requireAdminPage } from "@/lib/guard";
import { adminWindows, costPerAudit, evalHistory, feedbackStats, funnel, northStar, priceTest } from "@/lib/admin-metrics";
import { formatUsd } from "@/lib/costs";
import { REASON_LABELS } from "@/lib/feedback";
import { storeBackend } from "@/lib/store";

export const metadata: Metadata = { title: "Admin · MarCo", robots: { index: false } };

const pct = (x: number | null) => (x === null ? "–" : `${Math.round(x * 100)}%`);
const AUDIT_LABELS = { snapshot: "Snapshot", deep: "Deep audit", re_audit: "Re-audit" } as const;

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight sm:text-[28px]">{title}</h2>
        {note && <p className="text-sm text-slate-500">{note}</p>}
      </div>
      {children}
    </section>
  );
}

export default async function AdminPage(props: PageProps<"/admin">) {
  await connection();
  await requireAdminPage("/admin");
  const includeSample = (await props.searchParams).sample === "1";
  const { since7, since30 } = adminWindows();
  const backend = storeBackend();
  const [events, data, evals] = await Promise.all([backend.listEvents(since30), backend.adminData(since30), evalHistory()]);
  const f7 = funnel(events, since7, includeSample);
  const f30 = funnel(events, since30, includeSample);
  const costs = costPerAudit(data);
  const fb = feedbackStats(data);
  const star = northStar(data);
  const prices = priceTest(events, since30);

  return (
    <div className="space-y-12">
      <PageBand icon={LayoutDashboard} eyebrow="Site owner" title="Admin">
        <p className="text-slate-700">Last 7 and 30 days. Numbers are counts of events; visitors aren&apos;t tracked across visits.</p>
        <Link href="/admin/prospects" className="inline-flex font-medium text-indigo-700 hover:underline">
          Prospect reports
        </Link>
      </PageBand>

      <Section
        title="North star"
        note="Corrections approved with confirmed evidence (every sentence linked to a confirmed fact or a source), per active company (a company with a live audit in the last 30 days)."
      >
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <p>
            <span className="block text-sm font-medium text-slate-700">Corrections approved with confirmed evidence</span>
            <span className="font-mono text-3xl font-semibold">{star.approvedPerCompany === null ? "–" : star.approvedPerCompany.toFixed(2)}</span>
            <span className="block text-sm text-slate-600">
              per active company · {star.approved} {star.approved === 1 ? "correction" : "corrections"} across {star.activeCompanies} active{" "}
              {star.activeCompanies === 1 ? "company" : "companies"}
            </span>
          </p>
          <p className="border-t border-slate-200 pt-4">
            <span className="block text-sm font-medium text-slate-700">Outcome: published per active company</span>
            <span className="font-mono text-xl font-semibold">{star.perCompany === null ? "–" : star.perCompany.toFixed(2)}</span>
            <span className="block text-sm text-slate-600">
              {star.published} {star.published === 1 ? "correction" : "corrections"} marked published by the company
            </span>
          </p>
        </div>
      </Section>

      <Section
        title="Funnel"
        note={`Conversion is each step divided by the step before it. ${includeSample ? "Including" : "Excluding"} sample (mock) runs.`}
      >
        <Link href={includeSample ? "/admin" : "/admin?sample=1"} className="text-sm text-indigo-600 hover:underline">
          {includeSample ? "Exclude sample runs" : "Include sample runs"}
        </Link>
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="p-3 font-medium">Step</th>
                <th className="p-3 font-medium">7 days</th>
                <th className="p-3 font-medium">from previous</th>
                <th className="p-3 font-medium">30 days</th>
                <th className="p-3 font-medium">from previous</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {f30.map((s, i) => (
                <tr key={s.name} className="border-t">
                  <td className="p-3 font-sans">{s.label}</td>
                  <td className="p-3">{f7[i].count}</td>
                  <td className="p-3 text-slate-500">{pct(f7[i].fromPrevious)}</td>
                  <td className="p-3">{s.count}</td>
                  <td className="p-3 text-slate-500">{pct(s.fromPrevious)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Pricing test (30 days)" note="Starter shown at $49 or $79, 50/50 per browser.">
        <div className="grid gap-3 sm:grid-cols-2">
          {prices.map((p) => (
            <p key={p.price} className="rounded-2xl border border-slate-200 bg-white shadow-sm p-5">
              <span className="font-mono text-2xl font-semibold">${p.price}</span>
              <span className="block text-sm text-slate-600">
                {p.joins} of {p.views} pricing views joined the waitlist ({pct(p.rate)})
              </span>
            </p>
          ))}
        </div>
      </Section>

      <Section title="Cost per audit (30 days)" note="Estimated at paid rates (lib/pricing-rates.ts); a free-tier key costs $0. Live audits only.">
        <ul className="grid gap-3 sm:grid-cols-3">
          {costs.map((c) => (
            <li key={c.type} className="rounded-2xl border border-slate-200 bg-white shadow-sm p-5">
              <p className="text-sm text-slate-600">{AUDIT_LABELS[c.type]}</p>
              <p className="font-mono text-2xl font-semibold">{c.averageUsd === null ? "–" : formatUsd(c.averageUsd)}</p>
              <p className="text-sm text-slate-500">
                average of {c.audits} · {c.averageGeminiCalls === null ? "–" : c.averageGeminiCalls.toFixed(1)} Gemini calls
                {c.unknownRateCalls > 0 && ` · ${c.unknownRateCalls} calls with unknown rates not counted`}
              </p>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Finding feedback (30 days)" note="“Is this finding right?” answers.">
        <p className="rounded-2xl border border-slate-200 bg-white shadow-sm p-5 text-slate-700">
          <span className="font-mono">{fb.yes}</span> yes · <span className="font-mono">{fb.no}</span> no
          {fb.total > 0 && <> ({pct(fb.yes / fb.total)} yes)</>}
          {fb.topNoReasons.length > 0 && (
            <span className="block text-sm text-slate-600">
              Top “no” reasons: {fb.topNoReasons.map((r) => `${REASON_LABELS[r.reason]} (${r.count})`).join(", ")}
            </span>
          )}
        </p>
      </Section>

      <Section title="Eval history" note="Saved `npm run eval` runs. Targets: 0 false “inaccurate” labels, 0 omissions treated as errors.">
        {evals.length === 0 ? (
          <p className="text-slate-600">No saved runs.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="p-3 font-medium">Run</th>
                  <th className="p-3 font-medium">Versions</th>
                  <th className="p-3 font-medium">False “inaccurate”</th>
                  <th className="p-3 font-medium">Omissions as errors</th>
                </tr>
              </thead>
              <tbody>
                {evals.map((e) => (
                  <tr key={e.file} className="border-t">
                    <td className="p-3">
                      <LocalDate iso={e.ranAt} /> <span className="text-slate-500">· {e.model} · {e.examples} examples</span>
                    </td>
                    <td className="p-3 text-slate-600">
                      library v{e.libraryVersion}, analysis v{e.analysisPromptVersion}
                    </td>
                    <td className="p-3 font-mono">{e.falseInaccurate}</td>
                    <td className="p-3 font-mono">{e.omissionsAsErrors}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
