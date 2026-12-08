# SkillForge security model

SkillForge runs at [skillforge-quests.vercel.app](https://skillforge-quests.vercel.app). The checks of the hosted setup (sign-in, TLS, row-level security, two-account isolation, account deletion, the AI limits) and their results are in [LIVE_VERIFICATION_PLAN.md](LIVE_VERIFICATION_PLAN.md).

## Authentication and authorization

**Authentication** answers "who is asking". Supabase Auth signs people in with Google or GitHub (PKCE). There are no passwords or email links. Session cookies are `httpOnly`, `SameSite=Lax` and `Secure` everywhere except local development. The server verifies the token (`getClaims`) on every request and never trusts the cookie's contents.

**Provider rule:** the server accepts only a session whose `app_metadata.provider` is `google` or `github`. Any other, or a missing one (an email or phone sign-up left on in the dashboard), counts as signed out. That field names the account's first sign-up method.

**Deleted accounts:** a token stays valid for a while after its account is deleted. Before creating a Learner row for an id it has never seen, the server asks the Auth server (`getUser`) whether the account still exists, with no database transaction open. If it does not, or the answer can't be had, the request counts as signed out and nothing is written. Existing Learners need no extra call. A request that arrives while a deletion is still running, after the data is gone and before the Auth user is, can still leave an empty Learner row.

**Authorization** answers "what may they touch". It is enforced twice:

1. Use cases reach data only through the Learner's own Adventures. Another Learner's id reads as "not found".
2. PostgreSQL row-level security (RLS) applies the same ownership rule to every query.

`src/proxy.ts` checks the Host name and refreshes the session. It is never the only check: every protected page, Server Action and route handler verifies the session itself, before any database or AI work. The routes public by design are `/`, `/demo` (with its Skill pages), `/privacy`, `/sign-in`, `/auth/callback`, `/auth/sign-out` and `/api/health`. `/api/health` requires `Authorization: Bearer <CRON_SECRET>` and returns only `{ "ok": true }` or `{ "ok": false }`.

A **test-only auth provider** signs in any name with no password. It needs two settings and is refused in a production build and on hosting platforms. The `fixture` AI provider is guarded the same way.

## Database roles and connections

| Role | Used by | Connection | RLS |
| --- | --- | --- | --- |
| `skillforge_app` | The running app, `/api/health`, `npm run setup:check` | `SKILLFORGE_DATABASE_URL` | Applies |
| Owner (`postgres`) | `npm run db:migrate`, `db:setup-app-role`, `ai:usage` (read-only), the migration workflow, backups, the Supabase SQL editor | `SKILLFORGE_DATABASE_ADMIN_URL` | Bypassed |
| Supabase `service_role` (secret key) | Deleting the Auth user during account deletion | `SUPABASE_SECRET_KEY`, over the Auth Admin API | Bypasses RLS; SkillForge grants it nothing and sends it no database query |
| `anon`, `authenticated` | Nothing | Supabase Data API | No grant on the `skillforge` schema |

`skillforge_app` is not a superuser, cannot bypass RLS and owns nothing. The app never uses the owner connection; a production server that finds the admin URL in its environment logs a warning, and refuses a `SKILLFORGE_DATABASE_URL` that logs in as another role.

**TLS:** every connection the app and its scripts open to a host other than loopback (`127.0.0.1`, `localhost`, `::1`) is encrypted and verifies the server's certificate and host name (`scripts/lib/db-tls.mjs`). With `SKILLFORGE_DATABASE_CA_CERT` (the PEM certificate of the CA that signed the server's certificate), only that CA is trusted, whether the URL says `require`, `verify-ca`, `verify-full` or nothing. Without it, only a URL that already asks for verification against the system's CAs is accepted (`sslrootcert=system`, or `verify-ca` or `verify-full`); any other hosted connection is refused before it is opened. A setting that is not a CA certificate is refused. `disable`, `allow`, `prefer` and any other `sslmode` are refused too. In a production build these count as a bad `SKILLFORGE_DATABASE_CA_CERT` or `SKILLFORGE_DATABASE_URL`. Use the server's host name in the URL, not its IP address: postgres.js sends no server name for an address. The pooler's own connection to PostgreSQL is encrypted only with Supabase's "Enforce SSL" setting on ([DEPLOYMENT.md](DEPLOYMENT.md#1-supabase)).

**The app role's password** is never sent to the database. `db:setup-app-role` computes a SCRAM-SHA-256 verifier locally (random 16-byte salt, 4096 iterations) and sends only that, so no server log or statement history holds the password.

## Where RLS applies

- Every table in `skillforge` has RLS enabled. Nothing is granted to `PUBLIC`.
- Each Learner transaction first runs `set_config('skillforge.learner_id', <verified id>, true)`. The setting ends with the transaction, so a pooled connection cannot carry it to the next request. With no Learner bound, queries return no rows.
- The app role has no direct access to the global AI counters, the pause flag or the leases. It reaches them through a few `SECURITY DEFINER` functions, which run as the owner (so inside them RLS does not apply), have a fixed `search_path` and take the Learner from the transaction, never from a parameter.
- The owner bypasses RLS. That connection is for migrations and the owner's own maintenance.

## Secrets per environment

| Environment | Where secrets live | Which secrets |
| --- | --- | --- |
| Local | `.env.local` (git-ignored) | Local database passwords; optionally your own Supabase and AI keys |
| CI | None | The workflow references no secret; its database credentials are throwaway values |
| Vercel Preview | Vercel environment variables (Preview scope) | A separate staging project's values; no AI key. The live deployment has none: previews are private to the owner and show the error view on protected pages |
| Vercel Production | Vercel environment variables (Production scope), marked Sensitive | App database URL, Supabase keys, `CRON_SECRET`, AI key. Never the admin URL |
| GitHub `production` environment | Environment secret, behind required approval | `SKILLFORGE_DATABASE_ADMIN_URL` only |

- No secret has a `NEXT_PUBLIC_` name. The Supabase publishable key and project URL are public by design.
- Modules that read secrets are server-only. `npm run scan:secrets` builds with sentinel values in every secret setting and fails if one reaches the browser bundle.
- CI also searches committed files for common credential shapes.
- Logs name settings, never values; driver and provider error text is not logged.

## Rate limits

Only AI use is limited by SkillForge, in the database, so the limits hold across server instances: per-Learner and global daily call caps, a global daily **estimated**-spend cap, an emergency pause, and concurrency slots. Every call, including the repair call, is reserved before it is sent. The real backstop for cost is the spend limit in the provider's console. Defaults are in the README's settings table.

## Request protections

- Unknown `Host` names get a 403 (DNS-rebinding defence). On Vercel the deployment's own host names are allowed.
- The AI route handlers require a same-origin, JSON, size-limited request; Server Actions have Next.js's origin check.
- Headers on every response: `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and in production `Strict-Transport-Security`.

## Caching

- No `use cache` or `unstable_cache` on any data (tested).
- Every response except build assets is `private, no-store` or stricter. `/api/health` is `no-store`.
- Sign-out and account deletion load a new document, so the page shown afterwards comes from the server, not from a cache.
- **Drafts stay in the browser.** Unsent Quest answers and Reflections are kept in that browser's local storage (`skillforge:draft:*`) until they are submitted or the site's data is cleared, so sign-out and account deletion do not remove them.

## Known limitations and follow-ups

- **Follow-up: a strict script and style Content Security Policy with nonces.** Not built: it conflicts with the current prerendering setup. Today's CSP only forbids framing.
- No general request rate limit. Anyone with a Google or GitHub account can sign up and create Adventures, which could fill the free database. Vercel's and Supabase's platform limits are the only brake.
- The per-Learner daily AI cap starts again for a new account created after a deletion. The global daily cap and the spend cap still bound this.
- The AI spend figure is an estimate from provider-reported tokens, not a bill. It leaves out calls that are aborted or time out before the provider returns usage. The call caps and the Anthropic workspace's monthly spend limit still bound this.
- AI-written content can contain factual mistakes. Practical Quests are self-reported.
- The free database plan has no backups; see [DEPLOYMENT.md](DEPLOYMENT.md#backups).
- Account deletion removes SkillForge's data and the Auth user. Platform logs follow Vercel's and Supabase's own retention.
- Only production has been verified. Previews, a staging project and restoring a backup have not been tried.

## Reporting

Please report a security problem privately to the repository owner, not in a public issue.
