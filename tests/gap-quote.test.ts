/** Visibility-gap cards: the answer's first 2 sentences, not the whole answer. */
import { describe, expect, it } from "vitest";
import { leadSentences } from "@/lib/answer-format";
import scan from "../fixtures/samples/tally-scan-answers.json";

describe("leadSentences", () => {
  it("keeps the first 2 sentences, without Markdown symbols or headings", () => {
    const a = "### Top picks\nThe **best** tool depends on your team [1]. Here is a breakdown.\n\n1. **Fabriq** – digital boards.\n2. **Tervene** – huddles.";
    expect(leadSentences(a)).toBe("The best tool depends on your team. Here is a breakdown.");
  });

  it("stays short on a real long answer", () => {
    const first = (scan as { answers: { answer: string }[] }).answers[0].answer;
    const lead = leadSentences(first);
    expect(lead.length).toBeLessThan(400);
    expect(lead).not.toMatch(/\*\*|#/);
  });
});
