import Link from "next/link";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Shown when someone opens an audit that belongs to another account. */
export function NoAccess({ signedIn }: { signedIn: boolean }) {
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
