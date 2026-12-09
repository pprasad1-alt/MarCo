import { ChevronDown } from "lucide-react";

/** A collapsed section of a card; opened for printing (components/marco/print-expand.tsx). */
export function CardDetails({ summary, children, open = false }: { summary: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group/d rounded-xl border border-slate-200 bg-white">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
        {summary}
        <ChevronDown className="size-4 text-slate-500 transition-transform group-open/d:rotate-180 print:hidden" aria-hidden="true" />
      </summary>
      <div className="space-y-4 border-t border-slate-200 p-4">{children}</div>
    </details>
  );
}

