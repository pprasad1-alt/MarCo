import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyActionOp } from "@/lib/actions";
import { runSnapshotToEnd, startDeepAudit, startSnapshot } from "@/lib/audit";
import { applyFactReview } from "@/lib/facts";
import { companyHistory } from "@/lib/history";
import { resolveMode } from "@/lib/mode";
import { getSnapshotBundle, readStore, updateStore } from "@/lib/store";

const MOCK = resolveMode({});
let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "marco-history-"));
  process.env.MARCO_DATA_DIR = dir;
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("account history", () => {
  it("lists audits and each correction's status changes, newest first", async () => {
    const s = await startSnapshot("https://flowops.com", MOCK);
    if (!s.ok) throw new Error(s.error);
    await runSnapshotToEnd(s.auditId, MOCK);
    await updateStore({ brandId: s.brandId }, (data) => {
      const facts = data.facts.filter((f) => f.brandId === s.brandId);
      const r = applyFactReview(facts, { decisions: facts.map((f) => ({ id: f.id, decision: "confirm" as const, value: f.value })) }, new Date().toISOString());
      if (!r.ok) throw new Error(r.error);
      data.facts = data.facts.filter((f) => f.brandId !== s.brandId).concat(r.facts);
      data.brands.find((b) => b.id === s.brandId)!.factsReviewedAt = new Date().toISOString();
    });
    const d = await startDeepAudit(s.auditId, "pricing_plans", MOCK);
    if (!d.ok) throw new Error(d.error);
    await runSnapshotToEnd(d.auditId, MOCK);
    const action = (await getSnapshotBundle(d.auditId))!.actions.find((a) => a.outcome === "correction")!;
    for (const op of ["approve", "export", "publish"] as const) {
      await new Promise((r) => setTimeout(r, 5));
      await applyActionOp(action.id, { op });
    }
    const h = companyHistory(await readStore({ brandId: s.brandId }), s.brandId);
    expect(h.map((x) => x.kind)).toEqual(["published", "exported", "approved", "deep", "snapshot"]);
    expect(h[0]).toMatchObject({ label: "Correction marked published by you", href: `/action/${action.id}` });
    expect(h[3]).toMatchObject({ label: "Deep audit: Pricing and plans", detail: "Finished", href: `/audit/${d.auditId}/report` });
    expect(h.every((x, i) => i === 0 || h[i - 1].at >= x.at)).toBe(true);
  });
});
