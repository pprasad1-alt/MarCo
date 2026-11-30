import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The header band at the top of a page: full width, eyebrow, title and details.
 * "navy" for reports (white text on slate-950 with an indigo glow), "light" for the
 * other pages (slate-50). Prints as plain white with dark text.
 */
export function PageBand({
  tone = "light",
  icon: Icon,
  eyebrow,
  title,
  children,
  above,
  inner = "max-w-[960px]",
  className,
}: {
  tone?: "navy" | "light";
  icon?: LucideIcon;
  eyebrow?: ReactNode;
  title: ReactNode;
  /** Details, buttons and short notes under the title. */
  children?: ReactNode;
  /** Small things above the eyebrow, e.g. progress steps. */
  above?: ReactNode;
  /** Width of the band's content, to line up with the page below (e.g. "max-w-2xl"). */
  inner?: string;
  className?: string;
}) {
  const navy = tone === "navy";
  return (
    <header
      className={cn(
        "full-bleed -mt-10 mb-10 border-b",
        navy ? "navy-glow border-slate-900 text-white" : "border-slate-200 bg-slate-50",
        className,
      )}
      data-tone={tone}
    >
      <div className={cn("mx-auto space-y-4 px-4 py-10 sm:px-6 sm:py-12", inner)}>
        {above && <div className="flex flex-col items-start gap-3">{above}</div>}
        {eyebrow && (
          <p className={cn("flex items-center gap-2 text-sm font-medium", navy ? "text-indigo-200" : "text-indigo-700")}>
            {Icon && <Icon className="size-4" aria-hidden="true" />}
            {eyebrow}
          </p>
        )}
        <h1 className={cn("text-3xl font-semibold tracking-tight text-balance sm:text-4xl", navy ? "text-white" : "text-slate-900")}>{title}</h1>
        {children}
      </div>
    </header>
  );
}
