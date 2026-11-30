/**
 * Voice guide check (CLAUDE.md): scans all text in pages, components and copy for
 * words MarCo avoids. Negated uses ("not guaranteed", "a gap, not an error") are fine.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|md)$/.test(f) ? [p] : [];
  });
}

/** Text lines only: comments and the lists that define banned words are skipped. */
function textLines(): { file: string; line: string }[] {
  const skip = ["lib/summary.ts", "lib/compare.ts", "lib/eval.ts"];
  return [...files("app"), ...files("components"), ...files("lib"), "fixtures/samples/README.md", "evals/README.md"]
    .filter((f) => !skip.some((s) => f.endsWith(s)))
    .flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
        .map((line) => ({ file, line })),
    );
}

describe("voice guide", () => {
  const lines = textLines();

  it("never uses hype words", () => {
    const hype = /\b(boost(s|ed|ing)?|dominat\w*|doubled|tripled|skyrocket\w*|10x|game[- ]chang\w*|supercharg\w*)\b/i;
    expect(lines.filter((l) => hype.test(l.line)).map((l) => `${l.file}: ${l.line.trim()}`)).toEqual([]);
  });

  it("only mentions guarantees to say there are none", () => {
    const bad = lines.filter((l) => /guarantee/i.test(l.line) && !/(not|n't|n&apos;t|no|never)\s+(a\s+)?guarantee/i.test(l.line));
    expect(bad.map((l) => `${l.file}: ${l.line.trim()}`)).toEqual([]);
  });

  it('never calls an omission an "error"', () => {
    const bad = lines.filter((l) => /(omission|missing|left out|leaves out|gap)[^.]{0,40}\berrors?\b(?!\s*[:=(])/i.test(l.line) && !/(not|never)[^.]{0,30}\berrors?\b|(treated )?as errors|omissionsAsErrors/i.test(l.line));
    expect(bad.map((l) => `${l.file}: ${l.line.trim()}`)).toEqual([]);
  });
});
