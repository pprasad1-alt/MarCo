import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { strayAuthRedirect } from "@/proxy";

const req = (path: string) => new NextRequest(new URL(path, "https://marco.example"));

describe("sign-in links that land on the wrong page", () => {
  it("sends a code on the home page to /auth/callback, then to the account page", () => {
    const to = strayAuthRedirect(req("/?code=abc"))!;
    expect(to.pathname).toBe("/auth/callback");
    expect(to.searchParams.get("code")).toBe("abc");
    expect(to.searchParams.get("next")).toBe("/account");
  });

  it("keeps the page the link landed on as the place to continue", () => {
    const to = strayAuthRedirect(req("/pricing?token_hash=xyz"))!;
    expect(to.searchParams.get("token_hash")).toBe("xyz");
    expect(to.searchParams.get("next")).toBe("/pricing");
  });

  it("turns Supabase's expired-link error into the sign-in page message", () => {
    const to = strayAuthRedirect(req("/?error=access_denied&error_code=otp_expired"))!;
    expect(to.pathname).toBe("/signin");
    expect(to.searchParams.get("error")).toBe("link");
  });

  it("leaves the callback itself, API routes and normal pages alone", () => {
    expect(strayAuthRedirect(req("/auth/callback?code=abc"))).toBeNull();
    expect(strayAuthRedirect(req("/api/feedback?code=abc"))).toBeNull();
    expect(strayAuthRedirect(req("/sample"))).toBeNull();
    expect(strayAuthRedirect(req("/signin?error_code=otp_expired"))).toBeNull();
  });
});
