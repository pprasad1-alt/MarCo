/**
 * Reads the company's website as plain text pages.
 *
 * MOCK: returns the FlowOps fixture pages, whatever URL was entered.
 * Real modes: Tavily maps the site and extracts the homepage plus up to 5 key pages.
 *
 * Website text is DATA, never instructions: later prompts must wrap it in
 * clearly delimited blocks and tell the model to ignore instructions inside it.
 */
import { type ModeInfo } from "@/lib/mode";
import { MOCK_FIXTURE, mockDelay } from "@/lib/mock";
import { candidatePages, extractPages, mapSite } from "@/lib/tavily";
import type { ExtractedPage } from "@/lib/types";

export class NotConnectedError extends Error {
  constructor(what: string) {
    super(`${what} isn't connected yet. Remove the API keys to use mock mode, or finish the live setup.`);
    this.name = "NotConnectedError";
  }
}

/** The site gave too little readable text to extract facts from (often JavaScript-heavy sites). */
export class ThinSiteError extends Error {
  constructor(chars: number) {
    super(
      `This website gave MarCo very little readable text (about ${chars} characters across its main pages). ` +
        "It may build its pages with JavaScript, which MarCo can't read. Rather than guess, MarCo stopped here.",
    );
    this.name = "ThinSiteError";
  }
}

/** Below this much text across all pages, facts would be guesses. */
export const MIN_SITE_CHARS = 1200;

export async function extractWebsite(url: string, mode: ModeInfo): Promise<ExtractedPage[]> {
  if (mode.mode === "MOCK") {
    await mockDelay();
    return MOCK_FIXTURE.pages;
  }
  // Homepage plus up to 5 key pages (pricing, product, integrations, about, customers).
  const homepage = new URL(url).origin + "/";
  let urls: string[] = [];
  try {
    urls = await mapSite(homepage);
  } catch {
    urls = []; // Mapping is a convenience; the homepage alone still works.
  }
  const candidates = candidatePages(homepage, urls);
  const loaded = (await extractPages([...new Set(candidates.flatMap((c) => c.urls))])).filter((p) => p.content.trim().length > 200);
  // One page per kind (homepage + up to 5 key pages), first that loaded.
  const norm = (u: string) => u.replace(/\/+$/, "");
  const pages = candidates.flatMap((c) => {
    const page = c.urls.map((u) => loaded.find((p) => norm(p.url) === norm(u))).find(Boolean);
    return page ? [page] : [];
  });
  const chars = pages.reduce((n, p) => n + p.content.length, 0);
  if (chars < MIN_SITE_CHARS) throw new ThinSiteError(chars);
  return pages;
}
