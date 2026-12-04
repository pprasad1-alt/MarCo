import { Loader2 } from "lucide-react";

/** Shown while the first draft is written from the confirmed facts. */
export default function Loading() {
  return (
    <div className="mx-auto max-w-xl py-16 text-center" role="status">
      <Loader2 className="mx-auto size-8 animate-spin text-indigo-600" aria-hidden="true" />
      <p className="mt-4 text-lg font-semibold text-slate-900">Writing your draft from your confirmed facts…</p>
      <p className="mt-1 text-slate-600">This usually takes a few seconds.</p>
    </div>
  );
}
