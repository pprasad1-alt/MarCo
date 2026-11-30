import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as viewRoute } from "@/app/api/pricing/view/route";
import { POST as waitlistRoute } from "@/app/api/waitlist/route";
import { assignPrice, PRICE_COOKIE } from "@/lib/pricing";
import { storeBackend } from "@/lib/store";

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "marco-pricing-"));
  vi.stubEnv("MARCO_DATA_DIR", dir);
  for (const k of ["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]) vi.stubEnv(k, "");
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});
const post = (url: string, cookie = "", body?: unknown) =>
  new Request(`http://localhost${url}`, { method: "POST", headers: { "Content-Type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined });

describe("pricing fake door", () => {
  it("splits new visitors 50/50 between $49 and $79, and keeps each browser's price", () => {
    expect(assignPrice(undefined, () => 0.2)).toEqual({ price: 49, isNew: true });
    expect(assignPrice(undefined, () => 0.7)).toEqual({ price: 79, isNew: true });
    expect(assignPrice("79", () => 0.1)).toEqual({ price: 79, isNew: false });
    expect(assignPrice("12", () => 0.1)).toEqual({ price: 49, isNew: true }); // tampered cookie: re-assigned
    const picks = Array.from({ length: 2000 }, () => assignPrice(undefined).price);
    const share = picks.filter((p) => p === 49).length / picks.length;
    expect(share).toBeGreaterThan(0.45);
    expect(share).toBeLessThan(0.55);
  });

  it("records which price each visitor saw, and whether they joined (email kept out of events)", async () => {
    const first = await viewRoute(post("/api/pricing/view"));
    const { price } = await first.json();
    const cookie = `${PRICE_COOKIE}=${first.headers.get("set-cookie")!.match(new RegExp(`${PRICE_COOKIE}=(\\d+)`))![1]}`;
    expect([49, 79]).toContain(price);
    // Coming back: same price, no new cookie.
    const again = await viewRoute(post("/api/pricing/view", cookie));
    expect((await again.json()).price).toBe(price);
    expect(again.headers.get("set-cookie")).toBeNull();

    expect(await (await waitlistRoute(post("/api/waitlist", cookie, { email: "Founder@Example.com", plan: "starter" }))).json()).toEqual({ ok: true, alreadyJoined: false });
    expect(await (await waitlistRoute(post("/api/waitlist", cookie, { email: "founder@example.com", plan: "starter" }))).json()).toEqual({ ok: true, alreadyJoined: true });
    expect((await waitlistRoute(post("/api/waitlist", cookie, { email: "nope", plan: "starter" }))).status).toBe(400);

    const events = await storeBackend().listEvents("2000-01-01T00:00:00.000Z");
    expect(events.map((e) => [e.name, e.props.price])).toEqual([
      ["pricing_viewed", price],
      ["pricing_viewed", price],
      ["waitlist_joined", price],
    ]);
    expect(JSON.stringify(events)).not.toMatch(/example\.com/);
  });
});
