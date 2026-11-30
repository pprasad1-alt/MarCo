import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * MarCo logo: the shield mark (from public/brand) in a rounded navy tile, plus
 * the name set in the site's font. The full logo with its tagline is in
 * public/brand/marco-logo-full.jpg (for slides). The mark is decorative here;
 * the link around it carries the accessible name.
 */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <Image
        src="/brand/marco-mark@2x.png"
        alt=""
        width={32}
        height={32}
        priority
        className="size-8 rounded-lg ring-1 ring-slate-900/10"
      />
      <span className="text-lg font-semibold tracking-tight text-slate-900 on-hero:text-white">MarCo</span>
    </span>
  );
}
