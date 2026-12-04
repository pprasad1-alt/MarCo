/** MARCO_PRICE pins the Starter price for demos; unset, the $49/$79 test continues. */
import { describe, expect, it } from "vitest";
import { assignPrice, pinnedPrice } from "@/lib/pricing";
import { priceTest } from "@/lib/admin-metrics";
import type { MarcoEvent } from "@/lib/types";

describe("MARCO_PRICE", () => {
  it("pins 49 or 79, ignores anything else", () => {
    expect(pinnedPrice({ MARCO_PRICE: "79" })).toBe(79);
    expect(pinnedPrice({ MARCO_PRICE: " 49 " })).toBe(49);
    expect(pinnedPrice({ MARCO_PRICE: "99" })).toBeNull();
    expect(pinnedPrice({})).toBeNull();
  });

  it("a pinned price wins over the browser's cookie and sets no cookie", () => {
    expect(assignPrice("49", () => 0.9, { MARCO_PRICE: "79" })).toEqual({ price: 79, isNew: false, pinned: true });
  });

  it("unset: the 50/50 test continues", () => {
    expect(assignPrice(undefined, () => 0.1, {})).toEqual({ price: 49, isNew: true });
    expect(assignPrice(undefined, () => 0.9, {})).toEqual({ price: 79, isNew: true });
    expect(assignPrice("79", () => 0.1, {})).toEqual({ price: 79, isNew: false });
  });

  it("pinned views and joins are left out of the price test", () => {
    const at = new Date().toISOString();
    const ev = (name: MarcoEvent["name"], props: MarcoEvent["props"]): MarcoEvent => ({ name, userId: null, props, createdAt: at });
    const events = [
      ev("pricing_viewed", { price: 79 }),
      ev("pricing_viewed", { price: 79, pinned: true }),
      ev("waitlist_joined", { plan: "starter", price: 79, starterPrice: 79, pinned: true }),
    ];
    const row = priceTest(events, "2000-01-01T00:00:00.000Z").find((r) => r.price === 79)!;
    expect(row.views).toBe(1);
    expect(row.joins).toBe(0);
  });
});
