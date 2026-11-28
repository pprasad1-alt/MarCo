import { Archive } from "lucide-react";
import { LocalDate } from "@/components/marco/local-date";

/** Shown on any audit saved as a demo backup, so a replay is never mistaken for a live run. */
export function BackupLabel({ ranAt }: { ranAt: string }) {
  return (
    <p className="flex items-start gap-2 rounded-lg border border-slate-300 bg-slate-100 p-3 text-sm text-slate-800">
      <Archive className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>
        <span className="font-semibold">
          Saved result from <LocalDate iso={ranAt} withTime />.
        </span>{" "}
        This is a saved audit being replayed, not a live run.
      </span>
    </p>
  );
}
