import Link from "next/link";
import { connection } from "next/server";
import { UserRound } from "lucide-react";
import { authKind, currentUser } from "@/lib/auth";

/** Header: "Account" when signed in, otherwise "Sign in". Render inside <Suspense>. */
export async function UserNav() {
  await connection();
  // Also off when MARCO_ACCOUNTS=off (authKind() is "off" then).
  if (authKind() === "off") return null;
  const user = await currentUser();
  return user ? (
    <Link href="/account" className="inline-flex items-center gap-1.5 site-nav-link font-medium text-slate-600 hover:text-indigo-600">
      <UserRound className="size-4" aria-hidden="true" />
      Account
    </Link>
  ) : (
    <Link href="/signin" className="site-nav-link font-medium text-slate-600 hover:text-indigo-600">
      Sign in
    </Link>
  );
}
