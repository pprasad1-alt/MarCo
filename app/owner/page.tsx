import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { OwnerPassForm } from "@/components/marco/owner-pass-form";
import { limits } from "@/lib/limits";
import { OWNER_COOKIE, ownerPassConfigured, ownerToken } from "@/lib/owner";

export const metadata: Metadata = { title: "Owner pass · MarCo", robots: { index: false } };

export default async function OwnerPage() {
  await connection();
  const token = ownerToken();
  const active = Boolean(token && (await cookies()).get(OWNER_COOKIE)?.value === token);
  const cfg = limits();
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight">Owner pass</h1>
        <p className="text-slate-600">
          For the site owner. A browser with the owner pass isn&apos;t limited by MarCo&apos;s spending caps: 3 live
          snapshots per hour per browser, {cfg.perIpPerHour} per hour per network, and {cfg.dailySnapshots} snapshots and{" "}
          {cfg.dailyDeep} deep audits per day across all users. Gemini&apos;s own daily limit on your API key still applies.
        </p>
      </header>
      <OwnerPassForm configured={ownerPassConfigured()} active={active} />
    </div>
  );
}
