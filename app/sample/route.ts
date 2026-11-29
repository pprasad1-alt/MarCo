import { NextResponse, connection } from "next/server";
import { featuredSampleSlug } from "@/lib/sample-registry";

/**
 * "Sample report" links: the real, manually collected sample when one exists,
 * otherwise the fictional FlowOps example.
 */
export async function GET(request: Request) {
  await connection();
  const slug = featuredSampleSlug();
  return NextResponse.redirect(new URL(slug ? `/sample/${slug}` : "/sample/flowops", request.url), 307);
}
