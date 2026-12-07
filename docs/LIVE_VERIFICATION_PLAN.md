# Live verification plan

**Status:** waiting for the owner's approval. Nothing here has been run. It needs the owner's accounts, a deployment and, for the last part, paid AI calls.

Before starting, finish [DEPLOYMENT.md](DEPLOYMENT.md) steps 1–4 with `SKILLFORGE_AI_PROVIDER=none`. Previews need the staging Supabase project.

## 1. Pooler connectivity (free)

- Run `npm run setup:check` with the production values: every name present, and "reachable as skillforge_app, row-level security active" through the transaction pooler (port 6543, user `skillforge_app.<ref>`).
- `GET /api/health` with the cron secret returns 200; without it, 401.
- With "Enforce SSL on incoming connections" on, connect with `psql` and the app URL (the app's connection: `skillforge_app`, port 6543, `?sslmode=require`) and run `SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid();`. It must return `true`.
- Server verification: run `npm run setup:check` again from your computer, with `SKILLFORGE_DATABASE_CA_CERT` set to a CA certificate that did **not** sign the database's certificate (any other public root CA). It must say "not reachable" with a certificate error code (such as `SELF_SIGNED_CERT_IN_CHAIN`) and exit non-zero. With the right certificate it passes again.
- Load the Dashboard and a Skill Tree repeatedly in two browsers: no connection errors in the logs.

## 2. RLS on the hosted database (free)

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

## 3. Sign-in (free)

On **a preview** and on **production**, with both Google and GitHub:

- Sign in, land on the page you asked for, reload, sign out.
- Cancel at the provider: the sign-in page shows its message, not a blank page.
- Session cookies are `HttpOnly`, `Secure`, `SameSite=Lax`.

## 4. Account deletion (free)

With a throwaway account on each environment: delete it from `/account`, then check that the Auth user and its `skillforge.learner` row are gone, other accounts are untouched, and signing in again starts empty.

## 5. Real Claude calls (paid)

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

## Record

For each part, note the date, environment, result and any log line, without keys, URLs with passwords or personal data.
