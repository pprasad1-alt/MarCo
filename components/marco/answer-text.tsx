import { parseAnswer, type Inline } from "@/lib/answer-format";

function Text({ inline }: { inline: Inline }) {
  return (
    <>
      {inline.map((p, i) =>
        p.bold ? (
          <strong key={i} className="font-semibold text-slate-900">
            {p.text}
          </strong>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

/**
 * An AI answer with its tables, lists and bold text shown properly. Display only: the
 * stored answer is never changed, and links in it are shown as text (the answer is untrusted).
 */
export function AnswerText({ text }: { text: string }) {
  const blocks = parseAnswer(text);
  return (
    <div className="space-y-3 break-words">
      {blocks.map((b, i) => {
        if (b.type === "heading") {
          return (
            <p key={i} className="font-semibold text-slate-900">
              <Text inline={b.inline} />
            </p>
          );
        }
        if (b.type === "list") {
          const List = b.ordered ? "ol" : "ul";
          return (
            <List key={i} className={b.ordered ? "list-decimal space-y-1 pl-5" : "list-disc space-y-1 pl-5"}>
              {b.items.map((item, j) => (
                // The number the answer wrote, so a list split by a paragraph or blank line doesn't restart at 1.
                <li key={j} value={b.numbers?.[j]}>
                  <Text inline={item} />
                </li>
              ))}
            </List>
          );
        }
        if (b.type === "table") {
          return (
            // Wide tables scroll sideways on phones; focusable so keyboard users can scroll them too.
            <div key={i} tabIndex={0} role="region" aria-label="Table in the answer" className="overflow-x-auto rounded-md border border-slate-200 bg-white focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:outline-none">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-700">
                  <tr>
                    {b.header.map((c, j) => (
                      <th key={j} scope="col" className="p-2 font-medium">
                        <Text inline={c} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((r, j) => (
                    <tr key={j} className="border-t align-top">
                      {r.map((c, k) => (
                        <td key={k} className="p-2">
                          <Text inline={c} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        return (
          <p key={i} className="whitespace-pre-line">
            <Text inline={b.inline} />
          </p>
        );
      })}
    </div>
  );
}
