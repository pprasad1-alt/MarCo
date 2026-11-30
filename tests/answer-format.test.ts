/**
 * Part 3: answers shown with tables, lists and bold text, without changing the stored
 * text; sources grouped by website.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { displayedWords, groupSources, parseAnswer, parseInline } from "@/lib/answer-format";
import { ManualSample } from "@/lib/samples";

describe("answer formatting", () => {
  it("bold, Markdown tables, plain ' | ' tables and lists", () => {
    expect(parseInline("**Tally** is free.")).toEqual([
      { text: "Tally", bold: true },
      { text: " is free.", bold: false },
    ]);
    expect(parseInline("See [Tally](https://tally.so/?utm_source=x) and \\[1\\]")).toEqual([{ text: "See Tally and [1]", bold: false }]);

    const md = parseAnswer("Intro **bold**.\n\n| Plan | Price |\n| --- | --- |\n| **Pro** | $29 |\n\n- one\n- two\n1. first\n2. second");
    expect(md.map((b) => b.type)).toEqual(["paragraph", "table", "list", "list"]);
    expect(md[1]).toMatchObject({ type: "table", header: [[{ text: "Plan" }], [{ text: "Price" }]], rows: [[[{ text: "Pro", bold: true }], [{ text: "$29" }]]] });
    expect(md[3]).toMatchObject({ type: "list", ordered: true });

    // Sample answers store tables as plain "a | b" rows.
    const plain = parseAnswer("Plan | Monthly\nFree | $0\nPro | $29");
    expect(plain).toMatchObject([{ type: "table", rows: [[[{ text: "Free" }], [{ text: "$0" }]], [[{ text: "Pro" }], [{ text: "$29" }]]] }]);
    // One "a | b" line on its own isn't a table.
    expect(parseAnswer("Simple and free: Google Forms | Tally")[0].type).toBe("paragraph");
  });

  it("every Tally answer shows exactly its stored words (only formatting marks differ)", () => {
    const sample = ManualSample.parse(JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../fixtures/samples/tally.json"), "utf8")));
    let tables = 0;
    for (const a of Object.values(sample.assistants)) {
      for (const ans of a.answers) {
        const blocks = parseAnswer(ans.answer);
        tables += blocks.filter((b) => b.type === "table").length;
        const expected = ans.answer
          .split("\n")
          .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").replace(/^\s*#{1,6}\s+/, ""))
          .join(" ")
          .replace(/\|/g, " ")
          .split(/\s+/)
          .filter(Boolean);
        expect(displayedWords(blocks), `${a.appName} ${ans.questionId}`).toEqual(expected);
      }
    }
    expect(tables).toBeGreaterThan(5);
  });
});

describe("sources grouped by website", () => {
  it("counts links per site, keeps the first link, and groups redirect links by their title", () => {
    const groups = groupSources([
      { url: "https://tally.so/pricing", title: "pricing" },
      { url: "https://www.tally.so/help/compare", title: "tally" },
      { url: "https://tally.so/", title: "tally" },
      { url: "https://zapier.com/blog/tally-forms/", title: "zapier" },
      { url: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc", title: "tally.so" },
      { url: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/def", title: "tally.so" },
      { url: "", title: "Zapier +2" },
    ]);
    expect(groups.map((g) => [g.label, g.count])).toEqual([
      ["tally.so", 5],
      ["zapier.com", 1],
      ["Zapier +2", 1],
    ]);
    expect(groups[0].href).toBe("https://tally.so/pricing");
    expect(groups[2].href).toBeNull();
  });
});

describe("quotes as displayed", () => {
  it("leave off a leading list marker only", async () => {
    const { displayQuote } = await import("@/lib/answer-format");
    expect(displayQuote("- Flat Team Pricing: no per-seat fees.")).toBe("Flat Team Pricing: no per-seat fees.");
    expect(displayQuote("2. Tally (Best overall)")).toBe("Tally (Best overall)");
    expect(displayQuote("Pro | $29 | -10%")).toBe("Pro | $29 | -10%");
  });
});
