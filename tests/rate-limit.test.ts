import { describe, expect, it } from "vitest";
import { minutesUntilAllowed, parseStarts, WINDOW_MS } from "@/lib/rate-limit";

describe("live snapshot rate limit (3 per hour per browser)", () => {
  const now = 1_800_000_000_000;
  it("allows up to 3 in a rolling hour", () => {
    expect(minutesUntilAllowed(parseStarts(`${now - 1000},${now - 2000}`, now), now)).toBe(0);
    expect(minutesUntilAllowed(parseStarts(`${now - 10 * 60000},${now - 2000},${now - 1000}`, now), now)).toBe(50);
  });
  it("forgets starts older than an hour, and ignores junk", () => {
    expect(parseStarts(`${now - WINDOW_MS - 1},abc,${now - 5},${now + 99999}`, now)).toEqual([now - 5]);
  });
});
