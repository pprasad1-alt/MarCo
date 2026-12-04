/**
 * Pricing fake door (Phase 4). Paid plans don't exist yet: "Join the waitlist"
 * measures interest. Each new visitor randomly sees $49 or $79 for Starter (50/50),
 * kept for that browser in a cookie, so we can compare how many join at each price.
 */
export const PRICE_COOKIE = "marco_price";
export const STARTER_PRICES = [49, 79] as const;
export const GROWTH_PRICE = 129;
export type StarterPrice = (typeof STARTER_PRICES)[number];

export function parsePrice(value: string | undefined): StarterPrice | null {
  const n = Number(value);
  return (STARTER_PRICES as readonly number[]).includes(n) ? (n as StarterPrice) : null;
}

/**
 * MARCO_PRICE=49 or 79 pins the Starter price everyone sees (for demos). Pinned views and joins are
 * marked `pinned` and left out of the price test. Unset (or any other value): the 50/50 test continues.
 */
export function pinnedPrice(env: Record<string, string | undefined> = process.env): StarterPrice | null {
  return parsePrice(env.MARCO_PRICE?.trim());
}

/** The pinned price, the price this browser already sees, or a fresh 50/50 pick. */
export function assignPrice(
  existing: string | undefined,
  random: () => number = Math.random,
  env: Record<string, string | undefined> = process.env,
): { price: StarterPrice; isNew: boolean; pinned?: true } {
  const pin = pinnedPrice(env);
  // Pinned: no cookie is set, so the browser's own test price comes back once the pin is removed.
  if (pin) return { price: pin, isNew: false, pinned: true };
  const kept = parsePrice(existing);
  if (kept) return { price: kept, isNew: false };
  return { price: random() < 0.5 ? 49 : 79, isNew: true };
}

export const PLANS = {
  starter: {
    name: "Starter",
    features: ["Monthly AI audits", "Audit history and re-audit comparisons", "Up to 4 corrective drafts a month"],
  },
  growth: {
    name: "Growth",
    features: ["Everything in Starter", "More focus areas each month", "Unlimited corrective drafts"],
  },
} as const;
export type PlanKey = keyof typeof PLANS;

export function priceFor(plan: PlanKey, starter: StarterPrice): number {
  return plan === "starter" ? starter : GROWTH_PRICE;
}
