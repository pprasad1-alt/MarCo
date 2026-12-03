import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { advanceSnapshot, runSnapshotToEnd, startSnapshot } from "@/lib/audit";
import { liveQuestions, previewOf } from "@/lib/live-progress";
import { resolveMode } from "@/lib/mode";
import { getSnapshotBundle } from "@/lib/store";

const MOCK = resolveMode({});
let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "marco-live-progress-"));
  process.env.MARCO_DATA_DIR = dir;
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("live progress", () => {
  it("shows each question as it's asked, with a preview of each answer as it arrives", async () => {
    const s = await startSnapshot("https://flowops.com", MOCK);
    if (!s.ok) throw new Error(s.error);
    // Before the website is read, no questions exist yet.
    expect(liveQuestions((await getSnapshotBundle(s.auditId))!)).toEqual([]);
    await advanceSnapshot(s.auditId, MOCK); // reading
    await advanceSnapshot(s.auditId, MOCK); // crawl checks (mock report)
    await advanceSnapshot(s.auditId, MOCK); // facts: questions written
    await advanceSnapshot(s.auditId, MOCK); // question 1 answered
    await advanceSnapshot(s.auditId, MOCK); // question 2 answered
    const live = liveQuestions((await getSnapshotBundle(s.auditId))!);
    expect(live.map((q) => q.state)).toEqual(["done", "done", "asking", "next", "next"]);
    expect(live[0].text).toBe("What are the best project management software tools for fast-growing startups?");
    expect(live[0].answers).toHaveLength(1);
    expect(live[0].answers[0].preview.length).toBeLessThanOrEqual(221);
    expect(live[2].answers).toEqual([]);
    await runSnapshotToEnd(s.auditId, MOCK);
    expect(liveQuestions((await getSnapshotBundle(s.auditId))!).every((q) => q.state === "done" && q.answers.length === 1)).toBe(true);
  });

  it("makes plain, short previews (no Markdown or citation markers), cut at a word", () => {
    expect(previewOf("**Asana** is popular [1, 2]. *ClickUp* too [3].")).toBe("Asana is popular. ClickUp too.");
    const long = previewOf(`${"word ".repeat(100)}end`);
    expect(long.endsWith("…")).toBe(true);
    expect(long.length).toBeLessThanOrEqual(221);
    expect(long).not.toMatch(/wor…$/);
  });
});
