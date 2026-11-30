import Link from "next/link";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { accountsOn } from "@/lib/accounts";

/** Shown when someone opens an audit that belongs to another account (or, with accounts off, another browser). */
export function NoAccess({ signedIn }: { signedIn: boolean }) {
  if (!accountsOn()) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <h1 className="flex items-center gap-2 text-3xl font-semibold tracking-tight">
          <Lock className="size-6 text-slate-500" aria-hidden="true" />
          You don&apos;t have access to this audit
        </h1>
        <p className="text-slate-600">
          It was started in another browser. Only the browser that ran the snapshot can open it. If someone shared it
          with you, ask them for a share link.
        </p>
        <Button asChild>
          <Link href="/">Run your own free snapshot</Link>
        </Button>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="flex items-center gap-2 text-3xl font-semibold tracking-tight">
        <Lock className="size-6 text-slate-500" aria-hidden="true" />
        You don&apos;t have access to this audit
      </h1>
      <p className="text-slate-600">
        It belongs to another account. If it&apos;s yours, sign in with the email you used for it.
        {signedIn ? " You're signed in with a different account." : ""}
      </p>
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link href="/">Run your own free snapshot</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={signedIn ? "/account" : "/signin"}>{signedIn ? "Go to your account" : "Sign in"}</Link>
        </Button>
      </div>
    </div>
  );
}
