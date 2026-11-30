/**
 * Funnel events (Phase 4). Recorded on the server where each step happens.
 * Properties are never personal data (no emails, URLs or company names): only
 * things like the audit mode or the price shown. Visitors aren't tracked across
 * visits; anonymous events have no id at all. Recording never blocks or breaks
 * what the visitor is doing.
 */
import { errorKind, log } from "@/lib/log";
import { storeBackend } from "@/lib/store";
import { EventProps, type EventName } from "@/lib/types";

export async function track(name: EventName, opts: { userId?: string | null; props?: Record<string, string | number | boolean | null | undefined> } = {}): Promise<void> {
  try {
    const clean = Object.fromEntries(Object.entries(opts.props ?? {}).filter(([, v]) => v !== null && v !== undefined));
    await storeBackend().recordEvent({ name, userId: opts.userId ?? null, props: EventProps.parse(clean), createdAt: new Date().toISOString() });
  } catch (err) {
    log.warn({ event: "event_not_recorded", kind: errorKind(err), message: `${name}: ${(err as Error).message}` });
  }
}
