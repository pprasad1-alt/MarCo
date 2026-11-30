/**
 * The manually collected samples MarCo knows about (fixtures/samples/).
 *
 * To add one: put <name>.json (and, after `npm run sample:analyse`, its
 * <slug>.analysis.json) in fixtures/samples/ and add two lines below.
 * Files are checked when a page asks for them, so a mistake in one file shows
 * a clear error on that sample's page instead of breaking the whole site.
 */
import template from "@/fixtures/samples/TEMPLATE.json";
import templateAnalysis from "@/fixtures/samples/template.analysis.json";
import tally from "@/fixtures/samples/tally.json";
import tallyAnalysis from "@/fixtures/samples/tally.analysis.json";
import { ManualSample, SampleAnalysis, buildSampleReport, type SampleReport } from "@/lib/samples";

type Entry = { raw: unknown; analysis: unknown };

const ENTRIES: Entry[] = [
  { raw: template, analysis: templateAnalysis },
  { raw: tally, analysis: tallyAnalysis },
  // { raw: acme, analysis: acmeAnalysis },
];

export type SampleLookup =
  | { ok: true; report: SampleReport; analysisProblem: string | null }
  | { ok: false; error: string };

function slugOf(raw: unknown): string | null {
  return raw && typeof raw === "object" && "slug" in raw && typeof raw.slug === "string" ? raw.slug : null;
}

export function loadSample(slug: string): SampleLookup | null {
  const entry = ENTRIES.find((e) => slugOf(e.raw) === slug);
  if (!entry) return null;
  const parsed = ManualSample.safeParse(entry.raw);
  if (!parsed.success) {
    const problems = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "file"}: ${i.message}`);
    return { ok: false, error: problems.join("\n") };
  }
  const analysis = entry.analysis ? SampleAnalysis.safeParse(entry.analysis) : null;
  const saved = analysis?.success && analysis.data.slug === slug ? analysis.data : null;
  return {
    ok: true,
    report: buildSampleReport(parsed.data, saved),
    analysisProblem: analysis && !analysis.success ? "The saved reading of the answers couldn't be used." : null,
  };
}

/** The real (non-example) sample shown by the "Sample report" links, if one exists. */
export function featuredSampleSlug(): string | null {
  for (const e of ENTRIES) {
    const parsed = ManualSample.safeParse(e.raw);
    if (parsed.success && !parsed.data.isExample) return parsed.data.slug;
  }
  return null;
}
