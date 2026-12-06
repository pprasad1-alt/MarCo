import { Link2Off, Quote } from "lucide-react";
import { AnswerText } from "@/components/marco/answer-text";
import { answerListsSources, groupSources, leadSentences } from "@/lib/answer-format";
import { namesFromLayout } from "@/lib/named-brands";
import { mentionsBrand } from "@/lib/prompts";
import { cn } from "@/lib/utils";

type Source = { url: string; title?: string };

type Props = {
  /** The AI's exact words. Rendered as plain text, never as HTML. */
  quote: string;
  /** Who said it, e.g. "Gemini answer to: What are the best ...?" */
  attribution?: string;
  /** Sources the AI cited. Empty or missing = "Citation evidence unavailable", unless the answer lists its sources itself. */
  sources?: Source[];
  /** One line on why this matters to the business. */
  whyItMatters?: string;
  /** Show tables, lists and bold text (full answers). The text itself is never changed. */
  formatted?: boolean;
  /**
   * Visibility gap: `quote` is the whole answer; show its first 2 sentences and the brands it
   * named instead (from `namedInstead`, or read from the answer's lists and bold names).
   */
  visibilityGap?: boolean;
  namedInstead?: string[];
  /** Skip "Citation evidence unavailable" (the same answer's sources are already shown nearby). */
  hideMissingSources?: boolean;
  className?: string;
};

/** Only http(s) links are clickable; anything else is shown as text (links are untrusted). */
function safeHref(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export function EvidenceQuote({ quote, attribution, sources, whyItMatters, formatted = false, visibilityGap = false, namedInstead, hideMissingSources = false, className }: Props) {
  const hasSources = Boolean(sources && sources.length > 0);
  const named = visibilityGap ? (namedInstead ?? namesFromLayout(quote).filter((n) => mentionsBrand(quote, n))).slice(0, 6) : [];
  return (
    <figure className={cn("space-y-3", className)}>
      <blockquote className="relative rounded-xl border border-slate-200 bg-white/90 py-3 pr-4 pl-10 text-base text-slate-800">
        <Quote className="absolute top-3.5 left-3 size-4 text-slate-500" aria-hidden="true" />
        {visibilityGap ? (
          <p className="break-words">{leadSentences(quote)}</p>
        ) : formatted ? (
          <AnswerText text={quote} />
        ) : (
          <p className="break-words whitespace-pre-line">{quote}</p>
        )}
      </blockquote>
      {visibilityGap && named.length > 0 && (
        <p className="text-sm text-slate-700">
          <span className="font-medium">Brands named instead: </span>
          {named.join(", ")}
        </p>
      )}

      <figcaption className="space-y-1.5 text-sm text-slate-600">
        {attribution && <p>{attribution}</p>}

        {hasSources ? (
          <div>
            <span className="font-medium text-slate-600">Sources cited by the AI: </span>
            <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              {groupSources(sources!).map((g) => {
                const href = g.href ? safeHref(g.href) : null;
                const text = g.count > 1 ? `${g.label} (${g.count})` : g.label;
                return (
                  <li key={g.label} className="break-all">
                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="text-indigo-600 underline-offset-4 hover:underline"
                      >
                        {text}
                      </a>
                    ) : (
                      <span>{text}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : hideMissingSources || answerListsSources(quote) ? null : (
          <p className="flex items-center gap-1.5">
            <Link2Off className="size-4 shrink-0" aria-hidden="true" />
            Citation evidence unavailable
          </p>
        )}

        {whyItMatters && (
          <p className="text-slate-700">
            <span className="font-medium">Why it matters: </span>
            {whyItMatters}
          </p>
        )}
      </figcaption>
    </figure>
  );
}
