#!/usr/bin/env node
/**
 * npm run a11y: automated accessibility check (axe, WCAG 2.1 A and AA) on MarCo's main
 * pages, at desktop and phone size. Needs a running MarCo in mock mode with mock sign-in:
 *   BASE_URL=http://localhost:3000 npm run a11y
 * It signs in with the mock sign-in, runs a sample snapshot, confirms facts, runs a deep
 * audit, and checks each page along the way. Exits with an error if anything fails.
 * It also fails on any uncaught page error or console error, such as a React hydration
 * mismatch (#418).
 */
import { chromium, devices } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
let failures = 0;

async function check(page, label) {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  // The page title can arrive just after the content (streamed metadata). Wait for it, so a page
  // that really has no title still fails, but one that is a moment late doesn't.
  await page.waitForFunction(() => document.title.trim().length > 0, null, { timeout: 10000 }).catch(() => undefined);
  // The Next.js dev-tools badge is not part of MarCo.
  let results = await new AxeBuilder({ page }).withTags(TAGS).exclude("nextjs-portal").analyze();
  // While a page swaps in after a link click, its <title> is briefly empty. If that is the only problem
  // and the title is there now, check once more; a page that really has no title still fails.
  if (results.violations.length === 1 && results.violations[0].id === "document-title" && (await page.title()).trim()) {
    await page.waitForTimeout(500);
    results = await new AxeBuilder({ page }).withTags(TAGS).exclude("nextjs-portal").analyze();
  }
  if (results.violations.length === 0) {
    console.log(`PASS ${label}`);
    return;
  }
  failures += results.violations.length;
  console.log(`FAIL ${label}`);
  for (const v of results.violations) {
    console.log(`  - [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length})`);
    for (const n of v.nodes.slice(0, 3)) console.log(`      ${n.target.join(" ")}  ${(n.failureSummary ?? "").split("\n")[1]?.trim() ?? ""}`);
  }
}

async function run(kind) {
  const browser = await chromium.launch();
  // Reduced motion: sections fade up on scroll, and axe would otherwise measure contrast mid-fade.
  const size = kind === "phone" ? { ...devices["iPhone 13"] } : { viewport: { width: 1280, height: 900 } };
  const context = await browser.newContext({ ...size, reducedMotion: "reduce" });
  const page = await context.newPage();
  // Page errors (uncaught, including React's hydration errors) and console errors fail the run.
  const pageProblem = (text) => {
    failures += 1;
    console.log(`FAIL ${kind} ${page.url().replace(BASE, "") || "/"}: ${text.slice(0, 300)}`);
  };
  page.on("pageerror", (e) => pageProblem(`page error: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") pageProblem(`console error: ${m.text()}`);
  });
  const h1 = (text) => page.locator("main h1").filter({ hasText: text }).first().waitFor({ timeout: 90000 });
  const go = async (path, heading, label) => {
    await page.goto(BASE + path);
    await h1(heading);
    await check(page, `${kind} ${label}`);
  };

  await go("/", /See what AI says about you/, "landing");
  await go("/pricing", "Pricing", "pricing");
  await go("/ai-visibility-checklist", /AI visibility checklist/, "AI visibility checklist");
  await go("/privacy", "Privacy", "privacy");
  await go("/about", "About MarCo", "about");
  await go("/demo?debug=1", "Demo switchboard", "demo switchboard");
  await go("/terms", "Terms", "terms");
  await go("/sample/template", /How AI describes/, "sample report");
  await go("/sample/tally", /How AI describes/, "Tally sample report");
  await go("/signin", /Sign in/, "sign in");
  await go("/deleted", "Your data was deleted", "data deleted");

  // A snapshot, then the signed-in flow.
  await page.goto(BASE + "/");
  await page.getByLabel("Your company website").fill("flowops.com");
  await page.getByRole("button", { name: "Run free snapshot" }).click();
  await h1(/How AI describes/);
  await check(page, `${kind} snapshot results`);
  await page.getByRole("link", { name: /Create a free account/ }).click();
  await page.getByLabel("Work email").fill(`a11y-${kind}@example.com`);
  await page.getByRole("button", { name: /Sign in/ }).click();
  await h1("Confirm your facts");
  // Open the brand voice section so its form is checked too.
  await page.locator("summary", { hasText: "add your brand voice" }).click();
  await check(page, `${kind} confirm facts`);
  await page.getByRole("button", { name: "Confirm all remaining" }).click();
  await page.getByRole("button", { name: "Save and choose a focus area" }).click();
  await h1("Choose a focus area");
  await page.locator("label").filter({ hasText: "Pricing and plans" }).click();
  await check(page, `${kind} focus area and questions`);
  await page.getByRole("button", { name: /Run deep audit/ }).click();
  await h1(/What to fix/);
  await check(page, `${kind} deep audit report`);
  const reportUrl = new URL(page.url()).pathname;
  const cardHrefs = await page.getByRole("link", { name: /Open action card/ }).evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  await page.getByRole("link", { name: /Open action card/ }).first().click();
  await h1(/./);
  await check(page, `${kind} action card`);
  // The first card with a draft (a correction).
  const hrefs = cardHrefs;
  for (const href of hrefs) {
    await page.goto(new URL(href, page.url()).toString());
    await page.locator("main h1").first().waitFor();
    if (await page.getByRole("link", { name: /Generate draft|Open draft/ }).count()) break;
  }
  await page.getByRole("link", { name: /Generate draft|Open draft/ }).first().click();
  await h1(/^Draft for /);
  await check(page, `${kind} correction draft`);
  // The correction's action card (format picker + effort), then the FAQ answer format.
  await page.getByRole("link", { name: /Back to the action card/ }).click();
  await page.getByRole("group", { name: "Correction format" }).waitFor();
  await check(page, `${kind} correction action card`);
  await page.getByRole("button", { name: /FAQ answer/ }).click();
  await h1(/^Draft FAQ answer/);
  await check(page, `${kind} FAQ answer draft`);
  // "Delete my data" confirm dialog on the deep report (opened and closed, nothing deleted).
  await page.goto(new URL(reportUrl, page.url()).toString());
  await h1(/What to fix/);
  await page.getByRole("button", { name: "Delete my data" }).click();
  await page.getByRole("dialog").waitFor();
  await check(page, `${kind} delete my data dialog`);
  await page.getByRole("button", { name: "Keep my data" }).click();
  // Website coverage for the deep audit (mock reading of the fixture pages).
  await page.goto(new URL(reportUrl.replace(/\/report$/, "/coverage"), page.url()).toString());
  await page.getByRole("heading", { name: "Results by question" }).waitFor({ timeout: 90000 });
  await check(page, `${kind} website coverage`);
  await go("/account", "Your account", "account");
  await browser.close();
}

for (const kind of ["desktop", "phone"]) await run(kind);
console.log(failures ? `\n${failures} accessibility or page error problem(s) found.` : "\nNo accessibility problems or page errors found.");
process.exitCode = failures ? 1 : 0;
