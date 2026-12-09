import type { ClaimCheck } from "@/lib/types";

/** Draft claim checks grouped by fact, so each source fact is shown once (unlinked claims last, factId null). */
export function groupChecksByFact(checks: ClaimCheck[]): { factId: string | null; claims: string[] }[] {
  const groups = new Map<string | null, string[]>();
  for (const k of checks) {
    const key = k.supported ? k.factId : null;
    groups.set(key, [...(groups.get(key) ?? []), k.claimText]);
  }
  return [...groups].map(([factId, claims]) => ({ factId, claims })).sort((a, b) => Number(a.factId === null) - Number(b.factId === null));
}
