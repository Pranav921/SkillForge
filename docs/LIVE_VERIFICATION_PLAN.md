# Live verification

**Status:** run on production ([skillforge-quests.vercel.app](https://skillforge-quests.vercel.app)) on 2026-12-07, with the owner's approval and two real accounts (one GitHub, one Google). Previews were not verified: there is no staging project, so previews have no database. The results come first; the plan that was followed is below them.

## Results (production, 2026-12-07)

| Part | Result |
| --- | --- |
| 1. Pooler and TLS | **Pass.** `npm run setup:check`: reachable as `skillforge_app` through the transaction pooler, row-level security active. The connection reports `ssl = true`, with "Enforce SSL" on. With Supabase's CA certificate the server's certificate and host name verify; with another public root CA the connection fails with `SELF_SIGNED_CERT_IN_CHAIN`; with no certificate it is refused before connecting. `/api/health`: 200 with the cron secret, 401 without. |
| 2. RLS | **Pass.** Connected as `skillforge_app` with two real Learners: with no Learner bound, no Adventures are visible; bound to either Learner, only that Learner's rows are, and a DELETE or UPDATE of the other's Adventures affects 0 rows. Reading `ai_usage`, the AI counters, the pause flag and `_migration` is refused (`42501`). The Data API exposes only `public` and `graphql_public`. In the browser, each account got "Not found" for the other's Adventure and Skill addresses (a Starter Tree and an AI-built Adventure), neither Dashboard listed the other's, and a regeneration request for the other account's Skill returned 404 without an AI call. |
| 3. Sign-in | **Pass.** GitHub and Google sign-in both return to the app, with session cookies `HttpOnly`, `Secure` and `SameSite=Lax`. Cancelling at either provider shows "Sign-in didn't finish. Please try again." and sets no session. Sign-out removes the session cookies, `/account` then asks for sign-in, and the same person's session in another browser stays signed in. Supabase links a Google sign-in whose email matches an existing GitHub account to that same user, so both open the same Adventures. |
| 4. Account deletion | **Pass.** Deleting a Google account from `/account` showed "Your account and learning data have been deleted." Its Auth user then returned 404 from the Auth Admin API, its Learner row and Adventure were gone, and the other account was untouched. Signing in again with the same Google account started empty (0 XP, no Adventures); that account was deleted too. |
| 5. Real Claude calls | **Pass, 4 calls, estimated $0.11** (`claude-sonnet-5-5`, caps 8 calls and $0.60). Before any call: the environment switch, the database pause, the per-Learner cap, the site cap and the spend cap each refused a Goal with its own message and no provider call. Then an Adventure from a Goal (17 s; its Skill Tree opened with 3 Skills Available); one new Skill opened in two tabs at once (both showed the same Lesson, one call, about 18 s); reopened (no call, about 1 s); its Quest regenerated (one call, about 57 s); a second Skill opened (one call, about 18 s). Times run from the request to the finished page, checked against the call times in the usage table (the 48 s first recorded here for the second Skill included a 30-second wait in the test script). Passing the generated Quest raised XP from 100 to 200, kept after a reload, and marked the Skill Completed and Verified. `npm run ai:usage` matched the database counters. Comparing with Anthropic's console is the owner's step. |
| Public pages and headers | **Pass.** `/`, `/demo` and `/privacy` load signed out at phone and desktop widths with no horizontal scrolling and no console errors; protected pages redirect to sign-in; signed-out API calls get 401 or 403; the security headers are present. No test sign-in form exists in production. Fetching every page and script found no secret value and no credential pattern, only the publishable key. |
| Logs | No `[skillforge:config]` line, and the expected limit refusals. One repeated error on `/account`: Next.js reports that the Supabase client read the clock during its prerender pass. The page rendered correctly every time; fixing the log line is a follow-up. |

After these checks, AI was opened to everyone with smaller limits: 20 calls a day for the site, 6 per person, and an estimated $0.50 a day. With a person's counter set to 6, a Goal was refused in 2 s with the daily-allowance message and no provider call, which showed the new limit was live.

## The plan

Before starting, finish [DEPLOYMENT.md](DEPLOYMENT.md) steps 1–4 with `SKILLFORGE_AI_PROVIDER=none`. Previews need the staging Supabase project.

### 1. Pooler connectivity (free)

- Run `npm run setup:check` with the production values: every name present, and "reachable as skillforge_app, row-level security active" through the transaction pooler (port 6543, user `skillforge_app.<ref>`).
- `GET /api/health` with the cron secret returns 200; without it, 401.
- With "Enforce SSL on incoming connections" on, connect with `psql` and the app URL (the app's connection: `skillforge_app`, port 6543, `?sslmode=require`) and run `SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid();`. It must return `true`.
- Server verification: run `npm run setup:check` again from your computer, with `SKILLFORGE_DATABASE_CA_CERT` set to a CA certificate that did **not** sign the database's certificate (any other public root CA). It must say "not reachable" with a certificate error code (such as `SELF_SIGNED_CERT_IN_CHAIN`) and exit non-zero. With the right certificate it passes again.
- Load the Dashboard and a Skill Tree repeatedly in two browsers: no connection errors in the logs.

### 2. RLS on the hosted database (free)

Connect as `skillforge_app` (not through the SQL editor, which is the owner) with `psql` and the app URL, after two test accounts each started a Starter Tree:

```sql
SELECT current_user;                                   -- skillforge_app
SELECT count(*) FROM skillforge.adventure;             -- 0: no Learner bound
BEGIN;
SELECT set_config('skillforge.learner_id', '<user A id>', true);
SELECT DISTINCT learner_id FROM skillforge.adventure;  -- only A
DELETE FROM skillforge.adventure WHERE learner_id = '<user B id>';  -- DELETE 0
ROLLBACK;
SELECT * FROM skillforge.ai_usage;                     -- permission denied
```

Also check that the Data API does not serve the `skillforge` schema.

### 3. Sign-in (free)

On **a preview** and on **production**, with both Google and GitHub:

- Sign in, land on the page you asked for, reload, sign out.
- Cancel at the provider: the sign-in page shows its message, not a blank page.
- Session cookies are `HttpOnly`, `Secure`, `SameSite=Lax`.

### 4. Account deletion (free)

With a throwaway account on each environment: delete it from `/account`, then check that the Auth user and its `skillforge.learner` row are gone, other accounts are untouched, and signing in again starts empty.

### 5. Real Claude calls (paid)

**At most:** one Adventure, two Skills, one Regeneration, on production, with `claude-sonnet-5-5`. That is 4 calls, or 8 if every one needs its repair call.

**Set these caps first:**

| Where | Setting |
| --- | --- |
| Anthropic workspace | Monthly spend limit: $5 |
| Vercel Production | `SKILLFORGE_AI_PROVIDER=anthropic`, with `SKILLFORGE_ANTHROPIC_API_KEY` and `SKILLFORGE_ANTHROPIC_MODEL=claude-sonnet-5-5`; remove `SKILLFORGE_AI_DISABLED` (or set it to `0`), because it keeps AI off whatever else is set; redeploy after changing Vercel environment variables |
| Vercel Production | `SKILLFORGE_AI_DAILY_CAP=8` |
| Vercel Production | `SKILLFORGE_AI_DAILY_CAP_PER_LEARNER=8` |
| Vercel Production | `SKILLFORGE_AI_DAILY_BUDGET_USD=0.60` |
| Vercel Production | `SKILLFORGE_AI_PRICES={"claude-sonnet-5-5":{"inputPerMTok":2,"outputPerMTok":10}}` (check the current price) |
| Vercel Production | `SKILLFORGE_AI_TIMEOUT_MS=120000`; prefetch unset |

**Expected cost:** about $0.08 to $0.32 (4–8 calls at about $0.02–0.04 each), estimated from the 2026-12-01 evaluation. The daily budget stops new calls once the estimate reaches $0.60; the call in progress can go slightly over.

Steps:

1. Build one Adventure from a Goal. The Origin check does not return 403.
2. Open two Skills. Each finishes within the 300 s limit; reopening one makes no call.
3. Regenerate one uncompleted Quest.
4. Run `npm run ai:usage` with the admin URL and compare it with Anthropic's console.
5. Pause with `UPDATE skillforge.ai_control SET disabled = true;`, check the paused message, then restore your normal limits and redeploy.

Stop at the first unexplained error. Don't retry a failed call more than the caps allow.

### Record

For each part, note the date, environment, result and any log line, without keys, URLs with passwords or personal data.
