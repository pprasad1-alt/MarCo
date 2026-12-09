import { CircleAlert, CircleCheck } from "lucide-react";
import { claimUnits, type ClaimAnchor, type DraftFormat } from "@/lib/draft-formats";
import { inlineRuns, linePieces, parseDraft, sourceLineUrl } from "@/lib/draft-markup";
import type { ClaimCheck } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * A draft as it will read once pasted: "## " headings, paragraphs, "- " bullets and **bold**, nothing
 * else. Draft text is untrusted, so it is only ever shown as text (React escapes it); the one link is a
 * "Source: https://…" line. With `checks`, a small tick follows each claim that is linked to a fact (an
 * alert follows one that isn't); structural lines (headings, greeting, sign-off) get no mark.
 */
export function DraftView({ text, format, checks, className }: { text: string; format?: DraftFormat; checks?: Pick<ClaimCheck, "claimText" | "supported">[]; className?: string }) {
  const blocks = parseDraft(text);
  const marks = new Map<string, boolean>();
  if (checks) {
    for (const u of claimUnits(text, format)) {
      const c = checks.find((k) => k.claimText === u.text);
      if (c) marks.set(anchorKey(u.anchor), c.supported);
    }
  }
  const mark = (key: string) => {
    const supported = marks.get(key);
    if (supported === undefined) return null;
    return supported ? (
      <CircleCheck className="mb-0.5 ml-1 inline size-3.5 text-emerald-600" aria-label="Linked to a fact" role="img" />
    ) : (
      <CircleAlert className="mb-0.5 ml-1 inline size-3.5 text-rose-600" aria-label="Not linked to a fact" role="img" />
    );
  };
  return (
    <div className={cn("space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-[15px] leading-relaxed text-slate-900", className)}>
      {blocks.map((b, bi) => {
        if (b.type === "heading") {
          return (
            <p key={bi} className="text-lg font-semibold tracking-tight text-slate-900">
              <Inline text={b.text} />
            </p>
          );
        }
        if (b.type === "bullets") {
          return (
            <ul key={bi} className="list-disc space-y-1 pl-5 marker:text-slate-500">
              {b.items.map((item, ii) => (
                <li key={ii}>
                  <Inline text={item} />
                  {mark(`${bi}:i${ii}`)}
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p key={bi}>
            {b.lines.map((line, li) => {
              const url = sourceLineUrl(line);
              return (
                <span key={li}>
                  {li > 0 && <br />}
                  {url ? (
                    <>
                      Source:{" "}
                      <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-indigo-700 underline underline-offset-2">
                        {url}
                      </a>
                    </>
                  ) : (
                    linePieces(line).map((piece, pi) => (
                      <span key={pi}>
                        {pi > 0 && " "}
                        <Inline text={piece} />
                        {mark(`${bi}:${li}:${pi}`)}
                      </span>
                    ))
                  )}
                </span>
              );
            })}
          </p>
        );
      })}
    </div>
  );
}

function anchorKey(a: ClaimAnchor): string {
  return "item" in a ? `${a.block}:i${a.item}` : `${a.block}:${a.line}:${a.piece}`;
}

/** "**bold**" as <strong>; everything else as plain text. */
function Inline({ text }: { text: string }) {
  return (
    <>
      {inlineRuns(text).map((r, i) => (r.bold ? <strong key={i} className="font-semibold">{r.text}</strong> : <span key={i}>{r.text}</span>))}
    </>
  );
}
