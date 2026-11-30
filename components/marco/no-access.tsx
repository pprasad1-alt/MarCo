import Link from "next/link";
import { Lock } from "lucide-react";
import { NoticePage } from "@/components/marco/notice-page";
import { Button } from "@/components/ui/button";
import { accountsOn } from "@/lib/accounts";

/** Shown when someone opens an audit that belongs to another account (or, with accounts off, another browser). */
export function NoAccess({ signedIn }: { signedIn: boolean }) {
  if (!accountsOn()) {
    return (
      <NoticePage
        icon={Lock}
        title={<>You don&apos;t have access to this audit</>}
        actions={
          <Button asChild size="lg">
            <Link href="/">Run your own free snapshot</Link>
          </Button>
        }
      >
        <p>
          It was started in another browser. Only the browser that ran the snapshot can open it. If someone shared it
          with you, ask them for a share link.
        </p>
      </NoticePage>
    );
  }
  return (
    <NoticePage
      icon={Lock}
      title={<>You don&apos;t have access to this audit</>}
      actions={
        <>
          <Button asChild size="lg">
            <Link href="/">Run your own free snapshot</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href={signedIn ? "/account" : "/signin"}>{signedIn ? "Go to your account" : "Sign in"}</Link>
          </Button>
        </>
      }
    >
      <p>
        It belongs to another account. If it&apos;s yours, sign in with the email you used for it.
        {signedIn ? " You're signed in with a different account." : ""}
      </p>
    </NoticePage>
  );
}
