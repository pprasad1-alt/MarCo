import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** A short page with one message and one next step: not found, no access, errors. */
export function NoticePage({ icon: Icon, title, children, actions, role }: { icon: LucideIcon; title: ReactNode; children?: ReactNode; actions?: ReactNode; role?: "alert" }) {
  return (
    <div className="mx-auto max-w-xl py-6 sm:py-10" role={role}>
      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-md sm:p-8">
        <span className="inline-flex size-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
          <Icon className="size-6" aria-hidden="true" />
        </span>
        <h1 className="text-3xl font-semibold tracking-tight text-balance text-slate-900">{title}</h1>
        {children && <div className="space-y-3 text-slate-600">{children}</div>}
        {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
      </div>
    </div>
  );
}
