import { HardDrive } from "lucide-react";
import { accountsOn } from "@/lib/accounts";

/** With accounts off, reports live only in this browser. Hidden in print and when accounts are on. */
export function BrowserSavedNote() {
  if (accountsOn()) return null;
  return (
    <p role="note" className="flex items-start gap-2 text-sm text-slate-600 print:hidden">
      <HardDrive className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden="true" />
      <span>This report is saved in this browser. Use Share or Download as PDF to keep a copy.</span>
    </p>
  );
}

/** The same sentence, for an info tooltip next to the report's note (one note instead of two). */
export function browserSavedTip(): string | null {
  return accountsOn() ? null : "This report is saved in this browser. Use Share or Download as PDF to keep a copy.";
}
