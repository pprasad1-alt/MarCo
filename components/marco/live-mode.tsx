import { connection } from "next/server";
import { ModeBanner } from "@/components/marco/mode-banner";
import { getMode } from "@/lib/mode";
import { accountsOn } from "@/lib/accounts";

/**
 * Reads the mode at request time (not build time), so adding API keys later
 * takes effect without a rebuild. Render inside <Suspense>.
 */
export async function LiveModeBanner() {
  await connection();
  const mode = getMode();
  // Only mock and simulation get a site-wide strip; a Gemini audit names its mode in each report's details line.
  return mode.mode === "GEMINI_AUDIT" ? null : <ModeBanner mode={mode} />;
}

/** Renders children only in mock mode (checked at request time). */
export async function MockOnly({ children }: { children: React.ReactNode }) {
  await connection();
  return getMode().mode === "MOCK" ? <>{children}</> : null;
}

/**
 * Reads the accounts switch (MARCO_ACCOUNTS) at request time and renders `children(accounts)`.
 * Render inside <Suspense>. Pages are prerendered at build time, but the server renders them again on
 * each request; reading the switch in a prerendered part made the page's HTML and React's render
 * disagree whenever the build and the server saw different values (React error #418).
 */
export async function AccountsAware({ children }: { children: (accounts: boolean) => React.ReactNode }) {
  await connection();
  return <>{children(accountsOn())}</>;
}
