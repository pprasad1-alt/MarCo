/** Numbered lists keep the AI's own numbers, and answers that list their sources don't say "Citation evidence unavailable". */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AnswerText } from "@/components/marco/answer-text";
import { EvidenceQuote } from "@/components/marco/evidence-quote";
import { answerListsSources, parseAnswer } from "@/lib/answer-format";
import tally from "@/fixtures/samples/tally.json";

describe("numbered lists in answers", () => {
  it("keeps the written number when a paragraph or blank line splits the list", () => {
    const text = "Options:\n\n1. **Tally**\nFree and simple.\n\n2. **Typeform**\nPolished.\n\n3. Jotform";
    const lists = parseAnswer(text).filter((b) => b.type === "list");
    expect(lists.map((b) => (b.type === "list" ? b.numbers : null))).toEqual([[1], [2], [3]]);
    const html = renderToStaticMarkup(createElement(AnswerText, { text }));
    expect(html).toContain('<li value="1">');
    expect(html).toContain('<li value="2">');
    expect(html).toContain('<li value="3">');
  });

  it("bullet lists get no numbers", () => {
    const html = renderToStaticMarkup(createElement(AnswerText, { text: "- a thing\n- another" }));
    expect(html).not.toContain("value=");
  });

  it("every numbered item in the Tally sample shows the number its answer wrote", () => {
    for (const a of Object.values(tally.assistants).flatMap((x) => x.answers)) {
      const written = [...a.answer.matchAll(/^\s*(\d+)[.)]\s/gm)].map((m) => Number(m[1]));
      const shown = parseAnswer(a.answer).flatMap((b) => (b.type === "list" && b.ordered ? b.numbers! : []));
      expect(shown).toEqual(written);
    }
  });
});

describe("Citation evidence unavailable", () => {
  it("is hidden when the answer lists its sources itself", () => {
    for (const t of ["Tally is free.\n\nSources:\n- tally.so", "**Sources**\n1. Tally help", "See https://tally.so/pricing", "Tally is free. [tally.so]"]) expect(answerListsSources(t), t).toBe(true);
    for (const t of ["Tally is free.", "Pick [the one you like]", "Open-source tools are cheaper.", "Sources of revenue vary by plan."]) expect(answerListsSources(t), t).toBe(false);
    const listed = renderToStaticMarkup(createElement(EvidenceQuote, { quote: "Tally is free.\n\nSources: tally.so/pricing", sources: [], formatted: true }));
    expect(listed).not.toContain("Citation evidence unavailable");
  });

  it("still shows when an answer has no sources at all", () => {
    const none = renderToStaticMarkup(createElement(EvidenceQuote, { quote: "Tally is free.", sources: [], formatted: true }));
    expect(none).toContain("Citation evidence unavailable");
  });
});
