import type { Metadata } from "next";
import { KeyRound } from "lucide-react";
import { PageBand } from "@/components/marco/page-band";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { AdminUnlockForm } from "@/components/marco/admin-unlock-form";
import { accountsOn } from "@/lib/accounts";
import { ADMIN_COOKIE, adminKeyConfigured, isAdminCookie } from "@/lib/admin-key";

export const metadata: Metadata = { title: "Unlock admin pages · MarCo", robots: { index: false, follow: false } };

/** Only same-site admin paths. */
function safeAdminNext(next: unknown): string {
  return typeof next === "string" && /^\/(admin|backups)(\/|\?|$)/.test(next) && !next.startsWith("//") ? next : "/admin";
}

export default async function AdminUnlockPage(props: PageProps<"/admin/unlock">) {
  await connection();
  // With accounts on, admins are the signed-in emails in MARCO_ADMIN_EMAILS.
  if (accountsOn()) notFound();
  const next = safeAdminNext((await props.searchParams).next);
  const unlocked = isAdminCookie((await cookies()).get(ADMIN_COOKIE)?.value);
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <PageBand inner="max-w-xl" icon={KeyRound} eyebrow="Site owner" title="Unlock admin pages">
        <p className="text-slate-700">
          For the site owner. Enter the admin key once in each browser you use. That browser can then open the admin
          pages, prospect reports and demo backups, and isn&apos;t limited by MarCo&apos;s spending caps. Gemini&apos;s own
          daily limit on your API key still applies.
        </p>
      </PageBand>
      <AdminUnlockForm configured={adminKeyConfigured()} unlocked={unlocked} next={next} />
    </div>
  );
}
