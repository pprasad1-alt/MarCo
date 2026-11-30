import { NextResponse, connection } from "next/server";
import { errorKind, log } from "@/lib/log";
import { startSnapshot } from "@/lib/audit";
import { resolveMode } from "@/lib/mode";
import { MOCK_FIXTURE } from "@/lib/mock";
import { findFinishedSample, storeBackend } from "@/lib/store";

/**
 * /sample/flowops: the fictional FlowOps example, always clearly labeled mock data, even when
 * live keys are set. Reuses a finished sample if one exists (instant), otherwise
 * runs one through the normal progress screen.
 */
export async function GET(request: Request) {
  // Only ever run when someone opens the link, never ahead of time during a build.
  await connection();
  try {
    const done = await findFinishedSample(MOCK_FIXTURE.brand.url);
    if (done) return NextResponse.redirect(new URL(`/snapshot/${done}/results`, request.url), 303);
  } catch (err) {
    log.error({ event: "sample_lookup_failed", route: "sample", kind: errorKind(err), message: (err as Error).message }); // start a fresh sample
  }
  // Public and read-only: anyone can view it; "Try the full flow" makes a private copy.
  const started = await startSnapshot(MOCK_FIXTURE.brand.url, resolveMode({}), { visibility: "public" });
  if (!started.ok) return NextResponse.redirect(new URL("/", request.url), 303);
  await storeBackend()
    .setSampleBrandId(started.brandId)
    .catch((err) => log.error({ event: "sample_save_failed", route: "sample", kind: errorKind(err), message: (err as Error).message }));
  return NextResponse.redirect(new URL(`/snapshot/${started.auditId}`, request.url), 303);
}
