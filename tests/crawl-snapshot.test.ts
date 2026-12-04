/** A full mock snapshot saves the "Can AI tools read your site?" results with the audit. */
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runSnapshotToEnd, startSnapshot } from "@/lib/audit";
import { resolveMode } from "@/lib/mode";
import { getSnapshotBundle } from "@/lib/store";

const MOCK = resolveMode({});
let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "marco-crawl-"));
  process.env.MARCO_DATA_DIR = dir;
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("crawl checks in a snapshot", () => {
  it("are saved on the audit (mock: fixed results, no requests)", async () => {
    const s = await startSnapshot("https://flowops.com", MOCK);
    if (!s.ok) throw new Error(s.error);
    expect((await runSnapshotToEnd(s.auditId, MOCK)).status).toBe("done");
    const crawl = (await getSnapshotBundle(s.auditId))!.audit.crawl!;
    expect(crawl.site).toBe("https://flowops.com");
    expect(crawl.robots.crawlers.find((c) => c.token === "GPTBot")?.status).toBe("blocked");
    expect(crawl.pages.length).toBeGreaterThan(1);
    expect(crawl.pages.every((p) => p.url.startsWith("https://flowops.com/"))).toBe(true);
  });
});
