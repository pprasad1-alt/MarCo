import { describe, expect, it } from "vitest";
import scan from "@/fixtures/samples/tally-scan-answers.json";
import { firstSentence, landingData } from "@/lib/landing";

describe("landing page proof and example (from the Tally sample)", () => {
  const data = landingData()!;

  it("counts come from the sample data", () => {
    expect(data.proof).toEqual({ assistants: 3, answers: 15, mixUps: 1, namedUnprompted: 3 });
  });

  it("the example is Gemini's answer to the features question, quoted word for word", () => {
    const ex = data.example!;
    expect(ex.assistant).toBe("Gemini");
    expect(ex.question).toBe("What are the main features of Tally?");
    expect(ex.quote).toBe(
      "\"Tally\" most commonly refers to TallyPrime (the business accounting and ERP software) or Tally.so (the online form builder).",
    );
    expect(ex.collectedOn).toBe("30 Nov 2026");
    // "ChatGPT and Claude described the form builder": neither had brand confusion on that question.
    expect(ex.others).toEqual(["ChatGPT", "Claude"]);
    expect(ex.fact).toEqual({ value: "Tally is an online form builder", host: "tally.so", url: "https://tally.so/about" });
  });

  it("'Seen in MarCo's own Gemini check' holds: the saved Gemini scan answer to the same question also mentions TallyPrime", () => {
    const answers = JSON.stringify(scan);
    expect(answers).toMatch(/most commonly refers to two very different software platforms[^"]*TallyPrime/);
  });

  it("firstSentence stops at the first sentence end", () => {
    expect(firstSentence("One (a.b) thing. Two.")).toBe("One (a.b) thing.");
    expect(firstSentence("No full stop\nnext")).toBe("No full stop");
  });
});
