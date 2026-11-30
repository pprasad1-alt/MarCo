import { MODE_COPY } from "@/lib/mode";
import type { Audit } from "@/lib/types";

/** Shown only in the printed / PDF version: what this report is, its mode, its date and the disclaimers. */
export function PrintHeader({ title, mode, createdAt, isSample }: { title: string; mode: Audit["mode"]; createdAt: string; isSample?: boolean }) {
  const copy = mode ? MODE_COPY[mode] : null;
  const date = new Date(createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <div className="hidden space-y-1 border-b pb-3 text-sm text-slate-700 print:block">
      <p className="font-semibold text-slate-900">MarCo · {title}</p>
      <p>
        {copy ? `${copy.label}: ${copy.bannerText}` : "Mode not recorded."} · Run on {date} (UTC)
        {isSample ? " · Sample data for a fictional company." : ""}
      </p>
      <p className="text-slate-500">
        AI answers vary between runs, so these results are a sample, not a measurement. Findings marked “potential” compare
        answers with facts that weren&apos;t confirmed. A missing mention is a gap, not an error. MarCo never publishes anything.
      </p>
    </div>
  );
}
