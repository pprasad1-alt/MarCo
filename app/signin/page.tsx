import type { Metadata } from "next";
import { Mail } from "lucide-react";
import { PageBand } from "@/components/marco/page-band";
import Link from "next/link";
import { connection } from "next/server";
import { CircleAlert, CircleCheck, FlaskConical } from "lucide-react";
import { SignInForm } from "@/components/marco/sign-in-form";
import { Button } from "@/components/ui/button";
import { redirect } from "next/navigation";
import { accountsOn } from "@/lib/accounts";
import { authKind, currentUser, safeNextPath } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in · MarCo", robots: { index: false } };

const ERRORS: Record<string, string> = {
  link: "That sign-in link didn't work. It may have expired or already been used, or it was opened in a different browser. Request a new one below.",
  not_set_up: "Sign-in isn't set up on this site yet.",
};

export default async function SignInPage(props: PageProps<"/signin">) {
  await connection();
  // MARCO_ACCOUNTS=off: there is no sign-in; snapshots belong to the browser that ran them.
  if (!accountsOn()) redirect("/");
  const sp = await props.searchParams;
  const next = safeNextPath(typeof sp.next === "string" ? sp.next : null);
  const error = typeof sp.error === "string" ? ERRORS[sp.error] : null;
  const kind = authKind();
  const user = await currentUser();

  return (
    <div className="mx-auto max-w-md space-y-6">
      <PageBand inner="max-w-md" icon={Mail} eyebrow="Your account" title="Sign in or create your free account">
        <p className="text-slate-700">
          With an account, your facts, audits and corrections are saved, so you can come back and re-audit later. No
          password: we email you a sign-in link.
        </p>
      </PageBand>

      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      {user ? (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
          <p className="flex items-start gap-2 text-slate-800">
            <CircleCheck className="mt-0.5 size-5 shrink-0 text-green-700" aria-hidden="true" />
            You&apos;re signed in as {user.email}.
          </p>
          <Button asChild>
            <Link href={next}>Continue</Link>
          </Button>
        </div>
      ) : kind === "off" ? (
        <p className="rounded-2xl border border-slate-200 bg-white shadow-sm p-6 text-slate-600">
          Sign-in isn&apos;t set up on this site yet. You can still run a free snapshot and see its results.
        </p>
      ) : (
        <>
          {kind === "mock" && (
            <p className="flex items-start gap-1.5 text-sm text-slate-500">
              <FlaskConical className="mt-0.5 size-4 shrink-0 text-yellow-700" aria-hidden="true" />
              Mock sign-in: Supabase login isn&apos;t set up here, so no email is sent and you&apos;re signed in straight
              away. Only available in development.
            </p>
          )}
          <SignInForm next={next} mock={kind === "mock"} />
        </>
      )}
      <p className="text-sm text-slate-500">
        By continuing you agree to our{" "}
        <Link href="/terms" className="text-indigo-600 hover:underline">
          terms
        </Link>{" "}
        and{" "}
        <Link href="/privacy" className="text-indigo-600 hover:underline">
          privacy notice
        </Link>
        .
      </p>
    </div>
  );
}
