/** Landing copy that follows MARCO_ACCOUNTS: with accounts off, no FAQ or llms.txt wording mentions accounts. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as llms } from "@/app/llms.txt/route";
import { AUDIENCE, faq, freeOffer, HOME_TITLE, JOURNEY_STRIP, TAGLINE, WHY_NOW, WONT_DO } from "@/lib/site";

afterEach(() => vi.unstubAllEnvs());

describe("account wording switches with MARCO_ACCOUNTS", () => {
  it("accounts off: no FAQ answer mentions accounts; the private-data answer is per browser", () => {
    const off = faq(false);
    for (const f of off) expect(`${f.q} ${f.a}`, f.q).not.toMatch(/account/i);
    expect(off.find((f) => f.q === "Is my data private?")?.a).toBe(
      "Your audits are private to the browser that ran them, unless you create a share link. MarCo sends only public website content and the buyer questions to Gemini and Tavily. Share links show only public-source findings, expire after 30 days and can be turned off.",
    );
    expect(freeOffer(false)).toBe("Free snapshot and free deep audit");
  });

  it("accounts on: the account wording comes back", () => {
    expect(faq(true).find((f) => f.q === "Is my data private?")?.a).toMatch(/private to your account/);
    expect(faq(true).find((f) => f.q === "How much does it cost?")?.a).toMatch(/free account/);
    expect(freeOffer(true)).toBe("Free snapshot and free account");
  });

  it("the new FAQs: everything right, cost with a pricing link, and how it differs", () => {
    for (const accounts of [false, true]) {
      const list = faq(accounts);
      expect(list.find((f) => f.q === "What if AI gets everything right?")?.a).toContain("No correction recommended");
      expect(list.find((f) => f.q === "How much does it cost?")?.link).toEqual({ href: "/pricing", label: "See pricing" });
      expect(list.find((f) => f.q.startsWith("How is this different"))?.a).toMatch(/free snapshot asks 5, and the deep audit asks each of its 5 questions 3 times/);
    }
  });

  it("llms.txt follows the switch and carries the same FAQ", async () => {
    vi.stubEnv("MARCO_ACCOUNTS", "off");
    const off = await llms().text();
    expect(off).not.toMatch(/account/i);
    expect(off).toContain("free snapshot and free deep audit now");
    expect(off).toContain("### What if AI gets everything right?");
    expect(off).toMatch(/See pricing: https?:\/\/\S+\/pricing/);
    vi.stubEnv("MARCO_ACCOUNTS", "on");
    expect(await llms().text()).toContain("free snapshot and free account now");
  });
});

describe("landing additions", () => {
  it("audience line, sourced 'why now' figure, journey strip and trust strip", () => {
    expect(AUDIENCE).toBe("Built for founder-led B2B SaaS teams of 10 to 50 people without an SEO specialist.");
    expect(WHY_NOW.text).toMatch(/8% of visits when an AI summary appeared, and in 15% of visits without one/);
    expect(WHY_NOW.url).toMatch(/^https:\/\/www\.pewresearch\.org\/short-reads\/2025\/07\/22\//);
    expect(JOURNEY_STRIP).toEqual(["Confirm your facts", "Check your website coverage", "Deep audit (5 questions × 3 runs)", "Action card with a draft in your brand voice", "Re-audit with the same questions"]);
    const check = faq(false).find((f) => f.q === "What does MarCo check?")!.a;
    expect(check).toMatch(/AI crawlers can read your site/);
    expect(check).toMatch(/website coverage/);
    expect(check).toMatch(/brand name apart/);
    expect(WONT_DO).toEqual(["Never publishes for you", "Never calls a missing mention an error", "Every drafted claim tied to a source"]);
  });
});

describe("tagline", () => {
  it("is used for the home title and in llms.txt", async () => {
    expect(TAGLINE).toBe("See what AI says about you. Fix what's wrong.");
    expect(HOME_TITLE).toBe(`MarCo: ${TAGLINE}`);
    expect(await llms().text()).toContain(TAGLINE);
  });
});
