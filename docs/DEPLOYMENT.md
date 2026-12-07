# Deploying SkillForge: options and recommendation

**Status:** SkillForge is not deployed. It runs locally only. Nothing has been provisioned and no account has been created. This document prepares the decision; deploying needs the owner's approval.

**Researched:** 2026-11-27. Hosting prices and free tiers change often, so recheck each provider's own pricing page before choosing.

## What the current code needs from a host

These facts come from the code. Any host has to satisfy them, or the code has to change first.

| Need | Where it comes from | Consequence |
| --- | --- | --- |
| **A long-running Node.js 24 server** (`npm run build`, then `npm start`) | Next.js 16 with server actions, route handlers and request-time rendering (`cacheComponents`) | Static hosting can't run it. |
| **A persistent local disk** | `src/server/db/client.ts` accepts only `file:` database URLs. One libSQL connection is kept per process, so the foreign-key pragma always applies. | The SQLite file must survive restarts and redeploys. An ephemeral filesystem loses every Learner's progress. |
| **The source tree at runtime** | `src/server/db/migrate.ts` reads `src/server/db/migrations/*.sql` from the working directory on first use | Run `npm start` from the repository checkout, or copy that folder into the image. |
| **Exactly one instance** | The database is a local file, and the daily AI cap is a row in it | No horizontal scaling. A second instance would have a second, separate database. |
| **A long request budget** | Generation calls wait up to `SKILLFORGE_AI_TIMEOUT_MS` (60 s by default). A repair call can double that. First-open content generation runs while the page renders. | Allow request timeouts of at least about 130 s. |
| **No public access, without new work** | There is one Learner per install, resolved on the server (ADR-0002). There is no sign-in. | Anyone who can reach the URL shares the same progress, can delete Adventures and can use up the daily AI cap. |
| **Listening only on 127.0.0.1 by default** | `npm run dev` and `npm start` pass `--hostname 127.0.0.1` (release-prep ticket 03) | On your own computer, nothing else on the network can reach it. Inside a container, the platform's proxy connects from outside, so start with `npx next start --hostname 0.0.0.0` there. Do that only where the platform puts access control in front, because the app has no sign-in. |

Two more points need checking on any host behind a proxy:
- **The generation endpoints' Origin check** (`src/server/request-guard.ts`) compares the browser's `Origin` with the request's own protocol and `Host`. If a TLS-terminating proxy rewrites `Host`, or the app sees `http` while the browser uses `https`, Generate and Regenerate Quest return 403. Test both after the first deploy.
- **`fixture` is refused** in a production build and on hosts that set a known marker variable (`VERCEL`, `RENDER`, `FLY_APP_NAME`, `RAILWAY_ENVIRONMENT` and others in `src/server/ai/config.ts`). This is intended. Use `none`, `gemini` or `anthropic` when deployed.

## Options compared

| Option | Cost | Works with today's code? | Persistent data | Main limits |
| --- | --- | --- | --- | --- |
| **A. Your own computer, reached privately with Tailscale Serve** | $0 (Tailscale Personal is free for non-commercial use) | Yes, unchanged | Yes, the local `data/` folder | Only your own devices on your tailnet can reach it. The computer must be on. |
| **B. One small always-on container with a volume: Fly.io or Railway** | About $2–5 a month. Fly.io has no free allowance for new organizations. Railway Hobby is $5 a month including usage, and the trial gives a one-time $5. | Yes, with a volume mounted for the database | Yes, on the volume (back it up) | You pay monthly. It is public unless you add access control (no sign-in exists). |
| **C. Render** | The free tier has no disk and spins down after 15 idle minutes, which loses the database. Paid plans start at about $7 a month, plus a disk. | Paid plan only | Paid disk only | The free tier is unsuitable. |
| **D. Koyeb** | Free instance | No | Volumes can't attach to free instances, and the instance scales to zero | Unsuitable. |
| **E. Vercel Hobby with Turso (serverless with hosted libSQL)** | $0 on free tiers. Vercel Hobby is non-commercial only. Turso's free plan is listed at 100 databases and 5 GB. | **No.** It needs code changes first (below). | Yes, in Turso | Turso announced on 2026-10-02 that it is joining Supabase, and its future plans aren't stated. More moving parts. |

What option E would need before it could work:
1. `client.ts` accepts `libsql://` URLs with an auth token.
2. Foreign-key enforcement is re-verified on remote connections. Today's guarantee depends on one local connection.
3. Migrations are bundled with the serverless function, or run as a separate step.
4. The daily cap and the uniqueness-based race safety are re-verified against the remote database.

That is a material architecture change and needs owner approval.

## Recommendation

**Stage 1 (now, $0): option A.**
- Run the production build on your own computer and reach it from your phone or laptop with Tailscale Serve, which forwards your tailnet's requests to the app on 127.0.0.1.
- It needs no code change, and the data stays on your disk.
- Set `SKILLFORGE_ALLOWED_HOSTS` to the computer's MagicDNS name, or the app answers requests for that name with 403.
- It matches the current single-Learner design: only you can reach it.
- Don't use Tailscale **Funnel**. Funnel makes the app public, and the app has no sign-in.

**Stage 2 (only when other people should use it): add authentication first, then option B.**
- Authentication plugs in at `resolveLearner` in `src/server/learner.ts` (ADR-0002 designed that seam). It also needs a per-Learner AI limit, because today's daily cap is shared by the whole install.
- Both are product and architecture decisions for the owner.
- After that, one Fly.io or Railway instance with a volume is the simplest reliable host for this code.

**Not recommended now:** serverless (option E), because of the code changes above, and the free tiers of Render or Koyeb, because they lose the SQLite file.

## Configuration for a deployed instance

These are server-side environment variables; see the README for the full list. Never prefix them with `NEXT_PUBLIC_`.

| Variable | Deployed value |
| --- | --- |
| `NODE_ENV` | `production` (`npm start` sets it) |
| `SKILLFORGE_DATABASE_URL` | `file:/data/skillforge.db`, on the persistent volume. On a local computer, keep the default. |
| `SKILLFORGE_ALLOWED_HOSTS` | The host names people open the app by, comma-separated. `localhost` and IP addresses are always allowed; any other name gets a 403. |
| `SKILLFORGE_AI_PROVIDER` | `none` to start. `gemini` or `anthropic` only after the owner decides (below). |
| `SKILLFORGE_GEMINI_API_KEY` or `SKILLFORGE_ANTHROPIC_API_KEY` | Set as the host's secret, never in a file in the repository |
| `SKILLFORGE_GEMINI_MODEL` | Optional. The code default is `gemini-3.8-flash`. |
| `SKILLFORGE_GEMINI_THINKING_LEVEL` | Optional. The default is `low`; use `default` for a model without thinking levels. |
| `SKILLFORGE_ANTHROPIC_MODEL` | Required for `anthropic`. There is no default. |
| `SKILLFORGE_AI_DAILY_CAP`, `SKILLFORGE_AI_DAILY_CAP_PER_LEARNER`, `SKILLFORGE_AI_DAILY_BUDGET_USD` | Keep them low (the defaults are 150 calls, 25 per Learner and an estimated 3.00 USD a day). While the budget is above 0 (the default), a real provider needs `SKILLFORGE_AI_PRICES` for its model, or AI is unavailable. They are the install's spending guards; the figures are estimates, not a bill. |
| `SKILLFORGE_AI_MAX_CONCURRENT_PER_LEARNER`, `SKILLFORGE_AI_MAX_CONCURRENT` | Optional; the defaults are 1 and 3. |
| `SKILLFORGE_AI_DISABLED` | Set to `1` to pause AI everywhere (any value other than `0` also pauses it). The database flag `skillforge.ai_control` does the same without a redeploy. |
| `SKILLFORGE_AI_PREFETCH` | Leave unset (off) in production. |
| `SKILLFORGE_AI_PRICES` | Required for `gemini` or `anthropic` while the budget is above 0 (the default). For example: `SKILLFORGE_AI_PRICES={"claude-sonnet-5-5":{"inputPerMTok":2,"outputPerMTok":10}}`. Take the figures from the provider's pricing page. |
| `SKILLFORGE_AI_FIXTURE_ENABLED`, `SKILLFORGE_OFFER_SAMPLE` | Leave unset. They are test-only. |

## Before the first deployment

1. **Decisions for the owner** (listed below).
2. **Back up the database.** Copy `data/skillforge.db` while the app is stopped, or use the host's volume snapshots. There is no export feature.
3. **Security headers.**
   - `next.config.ts` already sends `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`, and it hides `X-Powered-By` (release-prep ticket 03).
   - For a public deployment, still add:
     - a script and style Content Security Policy, which needs Next.js nonce support
     - HSTS
   - `src/proxy.ts` already refuses unknown `Host` names, which stops DNS rebinding. It allows `localhost`, any IP address and the names in `SKILLFORGE_ALLOWED_HOSTS`.
   - `next.config.ts` is an owner sign-off path.
4. **Smoke test on the host:**
   - start a Starter Tree, pass a Quest, and restart the server; the XP must still be there
   - with AI configured, generate one Adventure and check that the Origin check doesn't return 403
5. **Watch the logs.** AI failures are logged as `[skillforge:ai] generation of <kind> failed: <type>`, with no keys or provider bodies.

## Decisions the owner needs to make

1. **Who should reach the app:** only you (Stage 1), or other people (Stage 2, which needs authentication first).
2. **Budget:** $0 on your own computer, or about $5 a month for an always-on host.
3. **AI provider and model:**
   - Gemini: pick the model id. The deprecations page names `gemini-3.6-flash` and `gemini-3.8-flash` as current stable Flash models; both show a free tier.
   - Anthropic: pick the model id.
   - Free tier or paid: Google's pricing page says free-tier content is used to improve Google's products and paid-tier content is not. Learner Goals and backgrounds would be sent.
4. **The daily cap**, and later a per-Learner limit.
5. **Backups:** how often, and where they're kept.

## Sources

- Vercel Hobby plan: https://vercel.com/docs/plans/hobby
- Render free tier: https://render.com/docs/free
- Fly.io pricing: https://fly.io/docs/about/pricing/
- Railway plans: https://docs.railway.com/pricing/plans
- Koyeb volumes: https://www.koyeb.com/docs/reference/volumes
- Turso pricing: https://turso.tech/pricing, and the acquisition news: https://supabase.com/blog/supabase-is-acquiring-turso
- Tailscale Serve: https://tailscale.com/kb/1312/serve, and free plans: https://tailscale.com/kb/1154/free-plans
- Gemini deprecations: https://ai.google.dev/gemini-api/docs/deprecations, and pricing: https://ai.google.dev/gemini-api/docs/pricing
