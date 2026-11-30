/**
 * Prospect reports (admin only): a snapshot of a company MarCo might help, plus a
 * short, editable outreach email built from the top finding. MarCo never sends it.
 */
import type { SnapshotResults } from "@/lib/results";
import { buildSummary } from "@/lib/summary";

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export function prospectEmailDraft(input: { brandName: string; category: string; results: SnapshotResults; shareUrl: string; ranAt: string }): string {
  const summary = buildSummary(input.results, { assistant: "Gemini", confirmed: false });
  const top = input.results.topFindings[0];
  const finding =
    top && top.kind === "visibility_gap"
      ? `For example, when asked “${top.question}”, it didn't mention ${input.brandName}.`
      : top && top.kind === "coverage_gap"
        ? `For example, when asked “${top.question}”, it left out: ${top.fact?.value ?? "a relevant fact"}.`
        : top && top.kind !== "accurate"
          ? `For example, when asked “${top.question}”, it said: “${top.quote.length > 220 ? `${top.quote.slice(0, 217)}…` : top.quote}”${top.fact ? ` Your website says: ${top.fact.value}.` : ""}`
          : "";
  return [
    `Subject: How Gemini describes ${input.brandName}`,
    "",
    "Hi,",
    "",
    `On ${shortDate(input.ranAt)} I asked Google's Gemini a few questions a buyer of ${input.category} might ask. ${summary.sentences[0] ?? ""}`.trim(),
    ...(finding ? ["", finding] : []),
    "",
    `Here's the short report (the link works for 30 days): ${input.shareUrl}`,
    "",
    "It's a small sample (5 questions, each asked once), so treat it as directional rather than conclusive. Happy to walk you through it if it's useful.",
    "",
    "Best,",
    "[Your name]",
  ].join("\n");
}
