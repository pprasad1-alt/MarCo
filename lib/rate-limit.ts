/**
 * Simple per-browser rate limit for live snapshots: 3 per rolling hour.
 * The browser keeps the start times in an httpOnly cookie (no account needed).
 * Mock runs and the sample report are not limited.
 */
export const SNAPSHOT_LIMIT = 3;
export const WINDOW_MS = 60 * 60 * 1000;
export const COOKIE = "marco_live_snapshots";

export function parseStarts(cookie: string | undefined, now: number): number[] {
  return (cookie ?? "")
    .split(",")
    .map(Number)
    .filter((t) => Number.isFinite(t) && t > now - WINDOW_MS && t <= now);
}

/** Returns minutes until the next snapshot is allowed, or 0 if one is allowed now. */
export function minutesUntilAllowed(starts: number[], now: number): number {
  if (starts.length < SNAPSHOT_LIMIT) return 0;
  const oldest = Math.min(...starts);
  return Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 60000));
}
