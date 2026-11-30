# Phase 2 setup: accounts and the new database tables

Do these in order. Steps 1 to 3 take about 5 minutes.

## 1. Database (Supabase -> SQL Editor -> New query)
1. Paste all of `supabase/schema.sql` and click **Run** (safe to re-run; adds the spending-cap counters).
2. Paste all of `supabase/phase2.sql` and click **Run**. It creates the new tables with row-level
   security and copies your existing data across. The result shows `brands_migrated` (how many
   companies were copied). The old tables are kept as a backup.
3. Paste all of `supabase/phase3.sql` and click **Run** (feedback on findings).
4. Paste all of `supabase/phase4.sql` and click **Run** (pricing waitlist, faster event counts).

## 2. Login settings (Supabase -> Authentication)
1. **Sign In / Providers -> Email**: enabled (it is by default). Magic links need no password settings.
2. **URL Configuration**:
   - Site URL: `https://marco-ai-project.vercel.app`
   - Redirect URLs: add `https://marco-ai-project.vercel.app/auth/callback` and, for preview
     deployments, `https://*-hackathon-2030.vercel.app/**`
3. Email: Supabase's built-in sender only delivers to members of your Supabase organization,
   about 2 emails an hour. Fine for testing. For real founders, add a custom SMTP sender
   (e.g. Resend, which needs a domain you own) under **Authentication -> Emails -> SMTP Settings**.

## 3. Vercel -> Project -> Settings -> Environment Variables
- `NEXT_PUBLIC_SUPABASE_URL`: your project URL (same as `SUPABASE_URL`)
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Project Settings -> API -> the `anon` / publishable key
- `MARCO_ADMIN_EMAILS`: your email (comma-separate several)
Then **Redeploy**.

## 4. Check it
- Sign in at `/signin` with your email and open the link in the same browser.
- Run a snapshot while signed out, then sign in: it appears under **Account -> Your companies**.
- Open one of your report links in a private window: it asks you to sign in.
