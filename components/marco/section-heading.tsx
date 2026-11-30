import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** A section title (28px) with an icon in a soft indigo tile, and an optional short line under it. */
export function SectionHeading({
  id,
  icon: Icon,
  children,
  description,
  aside,
  level = 2,
  className,
}: {
  id?: string;
  icon: LucideIcon;
  children: ReactNode;
  description?: ReactNode;
  /** Something small beside the title, e.g. an info tip. */
  aside?: ReactNode;
  level?: 2 | 3;
  className?: string;
}) {
  const Tag = level === 2 ? "h2" : "h3";
  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center gap-3">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <Tag id={id} className={level === 2 ? "text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]" : "text-xl font-semibold tracking-tight text-slate-900"}>
          {children}
        </Tag>
        {aside}
      </div>
      {description && <p className="text-slate-600">{description}</p>}
    </div>
  );
}
