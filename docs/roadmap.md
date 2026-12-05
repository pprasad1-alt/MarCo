# MarCo roadmap (Phase 6 groundwork)

**Status (2026-12-04):** item 4 (crawlability checks) is built and live. The rest is still a plan.
Items added later from the strategy doc are listed under "Later" at the end. Also built from the strategy doc:
brand voice for drafts (2026-12-04) and website coverage (2026-12-04: does your own site answer the
audit's questions; one batched Gemini call per group of pages, cached on the audit), and (2026-12-05) a brand-name clarity check on deep audits, correction formats (FAQ answer,
listing correction request), effort by rule and "Delete my data".

## Rollback

The point before the strategy-doc features (crawl checks, brand voice, website coverage, clarity check, correction
formats, effort, "Delete my data") is commit `6569547`, tagged `pre-features-demo` on GitHub.

- **Live site:** in Vercel, open the project's Deployments, find the production deployment from just before
  pull request #24 was merged, and choose "Instant Rollback". No code changes are needed, and you can undo it the same way.
- **Code:** the `pre-features-demo` tag marks that commit; a developer can restore or compare against it.
- Data saved after the features (e.g. brand voice, coverage results) stays in the database; the older version doesn't
  show it. An audit that is still running when you roll back may need to be started again.

Plan only, except where marked built. Each section has a short technical plan, a cost estimate,
risks, and the decisions you need to make first. Prices were checked on 30 November 2026 and
should be re-checked before building; "about" means a rough estimate, not a quote.

The trust rules in CLAUDE.md apply to everything below: no invented results, omissions are
never errors, findings stay directional, and only the customer marks something "Published".

## Summary

| # | Item | Rough running cost | New accounts or paid services | Suggested order |
|---|------|--------------------|-------------------------------|-----------------|
| 1 | ChatGPT and Claude audits | about $0.20–$0.50 per snapshot, $0.60–$1.50 per deep audit, per assistant | OpenAI and Anthropic API accounts (no free tier) | 4th |
| 2 | Monthly monitoring | one re-audit per company per month (about $0.30–$1.50 each) + free email tier | Resend + a domain you own (about $10–15 a year) | 3rd |
| 3 | Stripe billing | no monthly fee; about 2.9% + 30¢ per card payment, plus about 0.7% for subscriptions | Stripe account (needs business and bank details) | 2nd |
| 4 | Crawlability checks ("Found") **(built)** | about $0 (plain page requests, no AI) | none | 1st |
| 5 | Publishing integrations | $0 | none for MarCo; customers connect their own WordPress or Webflow | 5th |

Why this order: crawlability is free and makes the free snapshot more useful straight away.
Billing comes next, but only once the pricing test shows enough interest. Monitoring is the main
paid feature, so it needs billing first. More assistants cost the most per audit, so they come
once paying customers cover them. Publishing integrations matter least until people are
correcting things every month.

---

## 1. More assistants: ChatGPT and Claude audits

**Goal.** Run the same audit against ChatGPT (OpenAI API with web search) or Claude (Claude API
with web search). One assistant per audit, its own scorecard, never a combined score. Provider
and model saved with every run.

**Technical plan**
- **Data.** Add `assistant: "gemini" | "chatgpt" | "claude"` to `Audit`. Extend `UsageRecord.provider`
  with `openai` and `anthropic`. `AuditRun.modelId` already exists and keeps the exact model each
  answer came from. New run modes and labels: "ChatGPT audit (API with web search)" and
  "Claude audit (API with web search)", shown in the mode banner like "Gemini audit" today.
- **Answer call.** A new `lib/assistants/` folder with one small file per provider, all returning the
  same `LiveAnswer` type that `liveAnswer()` returns today. The step runner, time budget, waiting
  status, caps and cost logging stay as they are.
  - OpenAI: Responses API with the web search tool. Citations come back as URL annotations on the text.
  - Claude: Messages API with the web search tool (`web_search_20260209`). Citations come back as
    search result blocks and text citations.
  - Raw citations are stored exactly as returned, separately from verified sources (existing rule).
    No citations still means "citation evidence unavailable".
- **Reading the answers stays the same.** The analysis that labels claims (lib/live.ts, batched) keeps
  running on MarCo's own helper model, whichever assistant gave the answer. The labelling rules are
  then identical across assistants, and `npm run eval` still covers them.
- **Questions.** The same saved questions (prompt library v2), so assistants can be compared on the same
  questions. Re-audits reuse the assistant of their baseline; a different assistant is a new baseline.
- **Screens.** An assistant picker on the focus-area screen (Gemini selected by default). Reports and
  history show one scorecard per assistant, with the side-by-side view already built for the manual
  sample report (`/sample/[slug]`) reused for "same questions, different assistants".
- **Keys.** `OPENAI_API_KEY` and `ANTHROPIC_API_KEY`, server-side only, like the Gemini key.
- **Caps.** Separate daily caps per assistant (like `MARCO_DAILY_DEEP_LIMIT`), so one assistant can't
  use up the budget for the others.

**Cost estimate** (per answer, with 1–3 web searches)
- Web search: about $10 per 1,000 searches on both OpenAI and Claude, so about 1–3¢ per answer.
  Search results also count as input tokens.
- Tokens: depends on the model chosen. For Claude, Claude Opus 5.5 is $4/$20 per million input/output tokens
  and Claude Sonnet 5.5 is $2/$10. An answer with search results is roughly 5,000–10,000 input tokens and
  about 1,000 output tokens, so about 3–6¢ on Claude Sonnet 5.5 and 6–10¢ on Claude Opus 5.5. OpenAI is a
  similar range depending on the model; check its pricing page before building.
- So, per assistant: a 5-answer snapshot is about $0.20–$0.50; a 15-answer deep audit is about $0.60–$1.50.
- Neither OpenAI nor Anthropic has a free API tier, so this needs two paid accounts.

**Risks**
- **API ≠ app.** The API with web search doesn't behave exactly like the ChatGPT or Claude apps people use.
  Label it "API with web search", never "what ChatGPT tells your buyers". The manual sample report
  stays the way to show the apps themselves.
- **Model changes.** Providers update models often. The model is saved with each run, and the existing
  "Model version changed since baseline" warning covers re-audits.
- **Cost growth.** Three assistants means up to three times the cost per company. The per-assistant caps
  and cost logging handle this; the admin page already shows cost per audit.
- **Different citation shapes.** Each provider returns sources differently; each adapter needs tests that
  real citations are kept and none are invented.

**Decisions for you**
1. Open OpenAI and Anthropic API accounts (both paid, pay-as-you-go)?
2. Which models: the most capable (better answers, higher cost) or a cheaper one per provider?
3. Use each provider's official library (`openai`, `@anthropic-ai/sdk`), or plain web requests like the
   Gemini code? The official libraries are better maintained; plain requests add nothing to install.
4. Is a ChatGPT or Claude audit part of the paid plans only?

---

## 2. Monthly monitoring

**Goal.** For paid accounts, re-run the saved baseline questions every month and email a short summary
of what changed.

**Technical plan**
- **Schedule.** A `monitoring` setting per company (on/off, day of month, assistant). Off by default;
  needs an active paid plan.
- **Running it.** A daily scheduled job (Vercel cron, `/api/cron/monitor`, protected by a secret header)
  finds companies that are due and starts a re-audit with the exact saved questions, the same as
  "Run re-audit" today.
- **Finishing it.** A re-audit is about 18 steps of up to 50 seconds each, so it can't finish inside one
  scheduled call. Two options:
  - (a) Free: the daily job moves each due re-audit forward as far as its time allows, and finishes it
    over the next 1–3 days.
  - (b) Supabase `pg_cron` + `pg_net` (both included free) call the step endpoint every minute until
    it's done. Finishes in about 20 minutes.
  - (c) Vercel Pro ($20 a month) allows cron jobs every minute.
  Option (b) is the recommendation: free and fast.
- **Email.** When the re-audit finishes, build the summary from `lib/compare.ts` (issues seen less or
  more often, not seen, "No observed change", scorecard before → after) and the summary box
  (`lib/summary.ts`). Send with Resend (`lib/email.ts` already exists). The email links to the report
  and never claims cause ("directional, not proof").
- **Safety.** Monitoring re-audits count toward the daily caps. If Gemini's quota or a cap is hit, the
  run waits for the next day and the email says so instead of sending partial results as complete.
  Unsubscribe link in every email.

**Cost estimate**
- One re-audit per monitored company per month: about $0.30–$1.50 depending on assistant and model.
  Gemini audit today: Gemini 3.5 Flash is $1.50/$9.00 per million tokens plus $14 per 1,000 grounded searches.
- Gemini's free tier (about 20 requests a day) runs out at about one re-audit a day, so monitoring more than
  a few companies needs Gemini billing turned on.
- Resend free tier: 3,000 emails a month, 100 a day. Needs a domain you own (about $10–15 a year).
- Vercel Hobby: cron jobs run at most once a day, which is enough with option (b).

**Risks**
- **Noise.** One run of 15 answers can change month to month for no real reason. The email says
  "directional" and shows counts with their base ("2 of 3 runs").
- **Silent failures.** A scheduled job that fails quietly. Log every run, show "last checked" on the
  account page, and add failed runs to `/admin`.
- **Quota.** Many companies due on the same day. Spread due dates across the month.

**Decisions for you**
1. Turn on Gemini billing once there are paying customers?
2. Buy a domain for email (also needed for sign-in emails to outside users)?
3. Option (b) (Supabase scheduled calls, free) for finishing re-audits?

---

## 3. Billing (Stripe)

**Goal.** Charge for the plans the pricing test supports.

**Technical plan**
- **Gate first.** Only build once the pricing test has a clear signal. Suggested bar: at least 20 waitlist
  sign-ups in total, with the Starter price chosen from the $49 vs $79 results on `/admin`.
- **Checkout.** Stripe Checkout (Stripe's own payment page) for sign-up and the Stripe Customer Portal for
  changing plan, card or cancelling. MarCo never sees card numbers.
- **Webhooks.** `/api/stripe/webhook` checks Stripe's signature and handles: checkout completed,
  subscription updated or deleted, payment failed. It writes a `subscriptions` table (owner, plan, status,
  current period end) in Supabase, with the same RLS pattern as the other tables.
- **Plans → access.** Replace the free allowances (`lib/allowances.ts`) with plan allowances: Starter
  (monthly audits, history, up to 4 drafts a month), Growth (more focus areas, unlimited drafts). Admins
  stay exempt. The free snapshot stays free.
- **Pricing page.** `/pricing` switches from "Join the waitlist" to "Start plan"; waitlist members get an
  email when it opens.
- **Keys.** `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, server-side only. Build and test in Stripe's test
  mode first.

**Cost estimate**
- No monthly fee. About 2.9% + 30¢ per US card payment, plus about 0.7% for Stripe Billing (subscriptions).
  On a $49 plan that's about $2.06 a month per customer.
- Stripe Tax (sales tax) is optional, about 0.5% per transaction.

**Risks**
- **Getting webhooks wrong.** A missed "subscription deleted" leaves someone with access they don't pay for.
  Tests with Stripe's sample events, and a daily check against Stripe for active subscriptions.
- **Sales tax.** Depends on where you and your customers are. Worth a short check with an accountant.
- **Refunds and disputes.** Plain refund policy on `/terms` before charging anyone.

**Decisions for you**
1. Final Starter price after the test, and whether Growth stays $129.
2. Monthly only, or also yearly?
3. Stripe's official library (`stripe`) or plain web requests? The library handles webhook signatures and
   retries, so it's recommended here.
4. Stripe account in whose name (you or a company)?

---

## 4. Basic crawlability checks (the "Found" layer) (built 2026-12-04)

**Built:** "Can AI tools read your site?" on the free snapshot (lib/crawl.ts, lib/crawl-fetch.ts,
components/marco/crawl-section.tsx). The scope question below was answered by the owner: build it.

**Goal.** Before asking whether AI describes a company correctly, check whether AI tools can find and read
its site. A separate "Found" section on the snapshot, never mixed into the answer findings.

**Technical plan**
- **robots.txt rules for AI crawlers.** Fetch `/robots.txt` and report, per crawler, whether the homepage
  and key pages are allowed: GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-SearchBot, Claude-User,
  Google-Extended, Googlebot, PerplexityBot, CCBot. Plain parser in `lib/crawl.ts`, with tests built from
  real robots.txt examples.
- **Page reachability.** For the pages MarCo already reads (homepage + up to 5 key pages): HTTP status,
  redirects, `noindex` (meta tag or `X-Robots-Tag` header), and whether the readable text is mostly missing
  without JavaScript (like snov.io's prices). The last check compares a plain fetch with what Tavily read.
- **Structured data.** Find JSON-LD on those pages and list the types present (Organization,
  SoftwareApplication or Product, Offer with price, FAQPage) and obvious problems (invalid JSON, a price that
  conflicts with a confirmed fact).
- **Also checked.** `sitemap.xml` present, `/llms.txt` present (reported as "present / not present" only,
  no claim that it helps).
- **Display.** A "Can AI tools read your site?" box: each check with icon + text (Allowed / Blocked /
  Couldn't be checked). Wording stays factual: "GPTBot is blocked by robots.txt", never "this caused you
  to be left out".
- **Safety.** The same URL rules as today (http/https only, no private or loopback addresses), a timeout,
  a size limit, only pages on the company's own domain, and an honest user agent. No pretending to be an
  AI crawler.
- **Cost.** Plain web requests, cached with the site extraction. No AI calls.

**Cost estimate.** About $0. A few extra requests per snapshot.

**Risks**
- **Firewalls.** Some sites (e.g. behind Cloudflare's AI bot blocking) block AI crawlers at the firewall, not
  in robots.txt. MarCo can't see that from outside, so it says "robots.txt allows it; other blocking couldn't
  be checked".
- **Scope.** CLAUDE.md lists "SEO crawls" as out of scope before Nov 30. This is a small, fixed set of checks
  on pages MarCo already reads, not a site crawl. Confirm that's acceptable now.
- **Overclaiming.** Easy to imply that fixing robots.txt will get a company mentioned. The copy and the
  voice test (`tests/voice.test.ts`) guard against that.

**Decisions for you**
1. Show "Found" on the free snapshot, or only in the deep audit?
2. OK to lift the "SEO crawls" restriction for these fixed checks?

---

## 5. Publishing integrations (WordPress, Webflow)

**Goal.** Send an approved correction straight into the customer's own site as a draft, so they only have to
review and press publish themselves. Never auto-publish.

**Technical plan**
- **Only approved drafts.** The "Send as draft" button appears only on Approved drafts (all claim checks
  passed). It sets the status to Exported, like the Markdown/HTML export today.
- **WordPress.** REST API with an Application Password the customer creates in WordPress. MarCo creates a
  post or page with `status: "draft"`. It never sends `publish`.
- **Webflow.** Data API v2, as a Webflow app the customer authorises. MarCo creates a CMS item as a draft
  (`isDraft: true`) and never calls the publish endpoints.
- **Content.** Sanitised HTML from `lib/export.ts` (already escaped and tested). Links are checked again
  before sending.
- **Credentials.** Stored encrypted in Supabase (Vault), server-side only, per company. Smallest scopes
  possible. Customers can disconnect at any time, which deletes the stored credential.
- **"Published" stays customer-only.** MarCo can show "Draft created in WordPress on [date]", but only the
  customer's own "Mark as published" sets Published.

**Cost estimate.** $0 for MarCo. Customers use their own WordPress or Webflow plan.

**Risks**
- **Holding customer credentials.** The biggest risk in this roadmap. Encryption, smallest scopes, an audit
  log of every draft created, and a security review before launch.
- **Formatting.** Each CMS handles HTML differently; drafts need a preview and a "copy as Markdown" fallback.
- **Webflow app review.** Webflow apps need registration and may need review before other people can use them.

**Decisions for you**
1. WordPress first (simpler, more common), then Webflow?
2. Is this a Growth-plan feature?

---

## Before any of this starts

- Merge and settle Phases 1–5 on the live site (sign-in, admin, own snapshot).
- Re-check every price above on the providers' pricing pages.
- Each item gets its own plan, tests and pull request, as in Phases 1–5.

---

## Later (from the strategy doc)

Not built. Both add Gemini cost, so they wait until paying customers cover it.

- **Founder-written questions.** The founder can replace or add audit questions; their questions are
  tagged "customer-confirmed" so reports can tell them apart from MarCo's library. Extra Gemini cost:
  every added question is one more grounded answer per run (3 per deep audit), plus its share of the
  batched reading and of the website coverage check.
- **Larger generated question library (30 to 60 per company).** Generated from the confirmed facts and
  profile, for monitoring and a fuller picture. Extra Gemini cost: 30 to 60 grounded answers per run
  instead of 5 (about 6 to 12 times a snapshot's answer calls), more reading batches, and a bigger
  website coverage check. Needs its own daily caps and a real eval run before it becomes the default.
