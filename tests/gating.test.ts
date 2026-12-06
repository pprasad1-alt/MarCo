/** Part 4: a snapshot's full answers and claim checks unlock after facts are confirmed; share links stay gated. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AnswerPreviews, GATED_MESSAGE } from "@/components/marco/answer-previews";
import { SHARE_LINKS_GATED, snapshotAnswersGated } from "@/lib/gating";
import { loadSample } from "@/lib/sample-registry";

describe("which reports are gated", () => {
  it("a snapshot until its facts are confirmed; public samples never; share links always", () => {
    expect(snapshotAnswersGated({ factsReviewedAt: null, visibility: "private" })).toBe(true);
    expect(snapshotAnswersGated({ factsReviewedAt: undefined })).toBe(true);
    expect(snapshotAnswersGated({ factsReviewedAt: "2026-11-30T00:00:00.000Z", visibility: "private" })).toBe(false);
    expect(snapshotAnswersGated({ factsReviewedAt: null, visibility: "public" })).toBe(false);
    expect(SHARE_LINKS_GATED).toBe(true);
    expect(GATED_MESSAGE).toBe("Confirm your facts to see every answer and have each finding checked against facts you confirmed.");
  });
});

describe("the gated answers section", () => {
  it("lists every question with a 2-line preview, and no claim checks or full answers", () => {
    const found = loadSample("tally");
    if (!found?.ok) throw new Error("tally sample didn't load");
    const answers = found.report.assistants.find((a) => a.assistant === "claude")!.results.answers;
    const html = renderToStaticMarkup(createElement(AnswerPreviews, { answers }));
    expect(html).toContain("The 5 questions we asked");
    for (const a of answers) expect(html).toContain(a.run.promptText.replace(/'/g, "&#x27;"));
    expect((html.match(/line-clamp-2/g) ?? []).length).toBe(5);
    expect(html).toContain(GATED_MESSAGE);
    // No checks, badges or feedback.
    expect(html).not.toMatch(/Show all \d+ checks|Potential inaccuracy|Potentially accurate|Unverifiable|Is this finding right/);
    // Previews are short: the full answer text isn't on the page.
    const longest = answers.reduce((a, b) => ((a.run.answer ?? "").length > (b.run.answer ?? "").length ? a : b));
    expect(html).not.toContain((longest.run.answer ?? "").slice(-200));
  });
});
