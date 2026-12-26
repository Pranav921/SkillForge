# Deploying SkillForge to Vercel and Supabase

**Status:** deployed with these steps on 2026-12-07 at [skillforge-quests.vercel.app](https://skillforge-quests.vercel.app): Vercel Hobby (function region `cle1`, Cleveland) and Supabase Free (`us-east-2`, Ohio), production only, with AI on under small daily limits. [LIVE_VERIFICATION_PLAN.md](LIVE_VERIFICATION_PLAN.md) records what was checked. Creating accounts, deploying and enabling AI are the owner's decisions. Dashboard labels change, so treat menu names as a guide.

## Architecture

- **Vercel (Hobby):** the Next.js app on the Node.js runtime with Fluid compute. A daily cron calls `/api/health`.
- **Supabase (Free):** PostgreSQL 17 (schema `skillforge`) and Auth with Google and GitHub. The app connects through the transaction pooler as `skillforge_app`.
- **Anthropic (optional):** AI generation, off until you turn it on.
- **GitHub Actions:** CI with no secrets, and a manually started migration job.

Details: [ARCHITECTURE.md](ARCHITECTURE.md) and [SECURITY.md](SECURITY.md).

## Owner steps, in order

Replace `<ref>` with your Supabase project reference and `<domain>` with your production address (such as `your-app.vercel.app`; you can choose the project name in step 4 first).

### 0. Merge to `main`

**Deploying starts from `main`.** The first public release merged `public-release` into `main` (2026-12-07), and each later release does the same once its sync is on `public-release`. Three things depend on the default branch:

- Vercel's production branch (Git settings in the Vercel project; it should be `main`).
- The manual migration workflow's **Run workflow** button: `workflow_dispatch` runs only from a workflow file on the default branch.
- The `production` environment (step 6).

Vercel deploys as soon as the repository is imported (step 4), and again on every push. So set its environment variables during the import, before the first deploy.

### 1. Supabase

1. Create a project for production. Optionally create a second one ("staging") for preview deployments; the free plan allows two active projects. A staging project needs the same database steps (step 5: migrate and app role), run from your computer, because `migrate.yml` targets only `production`.
2. Pick the **region** closest to your users, and note it for Vercel.
3. Set a strong **database password** and store it in a password manager.
4. Open **Connect** and copy two connection strings:
   - **Session pooler** (port 5432), the admin URL: `postgres://postgres.<ref>:<database password>@<pooler host>:5432/postgres?sslmode=require`. Use it for migrations and backups. The direct connection is IPv6-only on the free plan, which GitHub's runners can't reach.
   - **Transaction pooler** (port 6543), the app URL. Change its user to `skillforge_app.<ref>` and its password to the app password you create next: `postgres://skillforge_app.<ref>:<app password>@<pooler host>:6543/postgres?sslmode=require`.

   Both URLs end in `?sslmode=require`. Then, **before the first deploy**, open Settings, then Database, then SSL Configuration, and:
   - turn on **"Enforce SSL on incoming connections"**. This restarts the database. It covers the shared pooler, including the pooler's connection to PostgreSQL ([Supabase's guide](https://supabase.com/docs/guides/platform/ssl-enforcement));
   - choose **"Download certificate"**. This is the certificate of Supabase's own CA (public, not a secret). SkillForge checks the database server's certificate and host name against it, and refuses to connect to a hosted server without it. Its whole text, `BEGIN` and `END` lines included, is the value of `SKILLFORGE_DATABASE_CA_CERT`. Download it from your own project's dashboard. For the live deployment it was "Supabase Root 2021 CA", which signs the pooler's certificate through "Supabase Intermediate 2021 CA".
5. Create the schema and the app role from your computer (PowerShell; use a long random app password made of letters and digits, so it needs no URL encoding):
   ```powershell
   $env:SKILLFORGE_DATABASE_CA_CERT = Get-Content -Raw "<path to the downloaded certificate>"
   $env:SKILLFORGE_DATABASE_ADMIN_URL = "<admin URL>"
   $env:SKILLFORGE_APP_DB_PASSWORD = "<app password>"
   npm ci
   npm run db:migrate
   npm run db:setup-app-role
   Remove-Item Env:SKILLFORGE_DATABASE_ADMIN_URL, Env:SKILLFORGE_APP_DB_PASSWORD, Env:SKILLFORGE_DATABASE_CA_CERT
   ```
6. **Data API:** keep `skillforge` out of the exposed schemas (Project Settings, Data API). SkillForge does not use the Data API.
7. **Keys:** under API Keys, copy the project URL, the **publishable** key and a **secret** key.
8. **Auth providers:** turn **off** the Email provider and anonymous sign-ins. Google and GitHub are turned on in steps 2 and 3.
9. **URL configuration** (Authentication):
   - Site URL: `https://<domain>`
   - Redirect URLs: `https://<domain>/**`
   - In the staging project, add the preview wildcard `https://*-<account-slug>.vercel.app/**` and use one preview address as its Site URL.

### 2. Google Cloud

1. Create a project, then configure the **consent screen** (Google Auth Platform): app name, support email, audience **External**, and only the `openid`, `email` and `profile` scopes. Publish it.
2. Create an **OAuth client** of type *Web application*.
3. **Authorized redirect URI:** `https://<ref>.supabase.co/auth/v1/callback` (add the staging project's too; it must match exactly).
4. Paste the client ID and secret into Supabase, Authentication, Providers, Google.

### 3. GitHub

1. Settings, Developer settings, **OAuth Apps**, New OAuth App.
2. Homepage URL: `https://<domain>`. **Authorization callback URL:** `https://<ref>.supabase.co/auth/v1/callback`.
3. Generate a client secret and paste both into Supabase, Authentication, Providers, GitHub. A staging project can use its own OAuth App or a second callback URL.

### 4. Vercel

1. **Import** the GitHub repository (framework: Next.js; keep the default build command). Set the Node.js version to 24.x.
2. Set the function **region** next to the Supabase region, and keep Fluid compute on (the AI routes ask for 300 s).
3. Keep **Automatically expose System Environment Variables** on: the app allows its own host names from them, and answers 403 to others.
4. Add the **environment variables** from the table below, Production and Preview separately, and `SKILLFORGE_AI_DISABLED=1` in both (it keeps AI off whatever else is set). Mark secrets as Sensitive. Set `SKILLFORGE_DATABASE_CA_CERT` in both Production and Preview, each with its own project's certificate (step 1.4); pasting it as several lines is fine. Do this during the import, as step 0 explains.
5. **Cron secret:** set `CRON_SECRET` to a random value of at least 16 characters, for example
   `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
   Vercel sends it with the daily cron from `vercel.json`.
6. **Deployment protection:** keep Vercel Authentication on for preview deployments.
7. With a custom domain, add any extra host name to `SKILLFORGE_ALLOWED_HOSTS`, and use it in Supabase's URL configuration.
8. **Deployments are automatic:** Vercel deploys on import and on every push, so the variables above must be set first. Pushes to the production branch (`main`, once merged; step 0) update production. To hold a release back, keep it off `main`.
9. **Don't skip preview builds with an Ignored Build Step.** When `main` is fast-forwarded to a commit whose preview build was skipped, Vercel skips the production deployment of that commit too (seen on 2026-12-07). Without a staging project, previews simply show the error view on protected pages.

### 5. Anthropic (only to enable AI)

1. Create a **dedicated workspace** for SkillForge.
2. Set a **monthly spend limit** on it. This is the real cost backstop; the app's own cap is an estimate.
3. Create a **new API key** in that workspace and add it to Vercel's Production variables only.
4. Do this after [LIVE_VERIFICATION_PLAN.md](LIVE_VERIFICATION_PLAN.md) is approved.

### 6. GitHub Actions

- CI (`.github/workflows/ci.yml`) needs no setup and no secret.
- For migrations from GitHub: Settings, Environments, create **`production`**, add yourself as a required reviewer, limit it to the `main` branch, and add the environment secret `SKILLFORGE_DATABASE_ADMIN_URL` (the session-pooler admin URL) and the environment **variable** `SKILLFORGE_DATABASE_CA_CERT` (the certificate from step 1.4; it is public, so it is not a secret).
- Run it from Actions, "Migrate production database", Run workflow. GitHub shows that button only once the workflow file is on the default branch.
- **Alternative:** run `npm run db:migrate` on your computer with the admin URL, as in step 1.5.

Migrations never run during a build, a deploy or a request. Apply a new one **before** deploying the code that needs it, and write migrations that the previous version of the app can still run against.

## Environment variables per environment

| Variable | Local | CI | Vercel Preview | Vercel Production |
| --- | --- | --- | --- | --- |
| `SKILLFORGE_DATABASE_URL` | local `skillforge_app` URL | set by the tests | staging app URL | production app URL (port 6543) |
| `SKILLFORGE_DATABASE_CA_CERT` | unset (loopback needs none) | unset | staging CA certificate | production CA certificate |
| `NEXT_PUBLIC_SUPABASE_URL` | optional for `npm run dev`; required for `npm start` | unset | staging | production |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | optional for `npm run dev`; required for `npm start` | unset | staging | production |
| `SUPABASE_SECRET_KEY` | optional for `npm run dev`; required for `npm start` | unset | staging | production |
| `CRON_SECRET` | optional for `npm run dev`; 16+ characters for `npm start` | unset | its own value | its own value |
| `SKILLFORGE_AI_PROVIDER` | your choice | set by the tests | `none` | `none` until verified, then `anthropic` |
| `SKILLFORGE_ANTHROPIC_API_KEY`, `SKILLFORGE_ANTHROPIC_MODEL` | optional | unset | unset | with `anthropic` |
| `SKILLFORGE_AI_PRICES` | with a real provider | unset | unset | with `anthropic` |
| `SKILLFORGE_AI_TIMEOUT_MS` | optional | unset | unset | `120000` (a call and its repair fit in 300 s) |
| `SKILLFORGE_DATABASE_ADMIN_URL` | for the database commands | throwaway | **never** | **never** |
| `SKILLFORGE_AUTH_PROVIDER`, `SKILLFORGE_AUTH_TEST_ENABLED`, `SKILLFORGE_AI_FIXTURE_ENABLED` | test only | set by the tests | unset | unset |

`SKILLFORGE_DATABASE_URL`, the three Supabase settings and `CRON_SECRET` are **required** in a production build, and so is `SKILLFORGE_DATABASE_CA_CERT` when the database is hosted: if one is missing or malformed, protected pages show the error view and the log names the variable. Without a staging project, leave Preview unconfigured: public pages work and protected ones show the error view. The README lists every optional setting; leave `SKILLFORGE_AI_PREFETCH` unset.

To check a set of values from your computer (it prints names, never values):

```powershell
npm run setup:check
```

## First-deploy smoke test

1. `/`, `/demo` and `/privacy` load signed out. A protected address sends you to sign in.
2. Check the logs for `[skillforge:config]` lines; there should be none.
3. Health: `curl.exe -i -H "Authorization: Bearer <CRON_SECRET>" https://<domain>/api/health` gives 200 and `{"ok":true}`; without the header, 401.
4. Sign in with Google, then with GitHub.
5. Start a Starter Tree, pass a Quest, reload: the XP is still there.
6. Open `/account`; delete a test account and check its user is gone in Supabase.
7. Vercel, Settings, Cron Jobs shows `/api/health` once a day.

## Backups

The free plan has **no backups**. Take a dump yourself, before every migration and on a schedule you can keep. This needs Docker and writes into the current folder:

```powershell
$env:PGURL = "<admin URL>"
docker run --rm -e PGURL -v "${PWD}:/backup" postgres:17 sh -c 'pg_dump -Fc -n skillforge -f /backup/skillforge-prod.dump -d $PGURL'
Remove-Item Env:PGURL
```

The dump holds users' learning data: store it privately, never in this repository (`*.dump` is git-ignored). It covers the `skillforge` schema, not Supabase Auth's own users. Restoring (`pg_restore --clean --if-exists` with the admin URL) overwrites data, so try it on the staging project first. This command has not been run against a hosted project.

## Rollback

- **Code:** in Vercel, use Instant Rollback to the previous production deployment (the free plan reaches only the one before). Then fix forward.
- **Database:** migrations are forward-only. Write the next numbered migration to undo a change, or restore a dump.
- **AI:** pause at once with `UPDATE skillforge.ai_control SET disabled = true;` in the Supabase SQL editor.
- **A leaked secret:** rotate it at its source, update Vercel (and GitHub), and redeploy.

## Free-plan limits

Figures read from the providers' documentation on 2026-12-06; recheck before relying on them.

- **Supabase Free:** 500 MB database, 50,000 monthly active users, 5 GB egress, 2 active projects, 200 pooler clients, no backups. A project **pauses after one week of low activity** and must be resumed by hand in the dashboard. The daily health cron makes one query to help prevent that; it is not a guarantee.
- **Vercel Hobby:** non-commercial use only; functions up to 300 s; 1 million invocations and 4 hours of active CPU a month (going over pauses the account); cron at most once a day, at an approximate time.

## Running privately instead

To use it only yourself without any hosting, run it on your own computer and reach it with Tailscale Serve (HTTPS, which sign-in needs). Set `SKILLFORGE_ALLOWED_HOSTS` to the MagicDNS name and add `https://<name>/**` to Supabase's Redirect URLs. Don't use Tailscale Funnel, which makes it public.
