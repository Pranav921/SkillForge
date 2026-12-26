# SkillForge

**Turn something you want to learn into a game-like skill tree.** Pick a ready-made Starter Tree, or describe a Goal and let an AI model build one. Then learn one Skill at a time: a short Lesson, then a Quest you have to pass before the next Skills unlock. Passing Quests earns XP and Levels; beating the Boss Quest conquers the Adventure.

**Live at [skillforge-quests.vercel.app](https://skillforge-quests.vercel.app)** (deployed 2026-12-07 on Vercel and Supabase free plans). Sign-in, keeping each person's data separate, account deletion and the AI limits were checked on the live site ([results](docs/LIVE_VERIFICATION_PLAN.md)). It also runs on your own computer and works fully without AI.

**Try it in a few minutes:**

1. Open the [read-only demo](https://skillforge-quests.vercel.app/demo); no account needed.
2. Sign in with Google or GitHub and start a Starter Tree (Python, Chess or Guitar). Pass the first Quest and watch the next Skills unlock.
3. Describe something you want to learn under "Build an Adventure from a Goal". Claude builds the Skill Tree, and writes each Lesson and Quest the first time you open its Skill. AI use is limited per person and per day ([Limitations](#limitations)).
4. Your progress stays with your account. You can delete the account and everything stored with it from the Account page.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/landing-dark.png">
    <img src="docs/screenshots/landing-light.png" alt="The landing page: a headline, the Sign in to start and Explore the demo actions, and the read-only Python Basics Skill Tree as a map" width="49%">
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/first-visit-dark.png">
    <img src="docs/screenshots/first-visit-light.png" alt="A new Learner's Home: the three steps of how it works, the Build an Adventure from a Goal form and the top of the Starter Trees" width="49%">
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/skill-inspector-dark.png">
    <img src="docs/screenshots/skill-inspector-light.png" alt="A new Python Basics Skill Tree on the Map, with Running Python selected: the first Skill is the Recommended next and the rest are Locked, the Boss Quest is at the end, and the inspector beside the Map shows what the Skill needs, what it unlocks and the Start Lesson action" width="49%">
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/lesson-dark.png">
    <img src="docs/screenshots/lesson-light.png" alt="The Running Python Lesson from the hand-written Python Basics Starter Tree, in a reading column" width="49%">
  </picture>
</p>

<sub>Screenshots show the hand-written Python Basics Starter Tree, taken with `node scripts/capture-screenshots.mjs` against a local server (no AI is called).</sub>

## Features

- **Skill Trees with real prerequisites.** A Skill unlocks when its Prerequisites are Completed. A Map and a List show the tree (pan, zoom, selection and an inspector). One recommended next step, the same on every screen, with the reason: the earliest Available Skill, so foundations come first.
- **One designed interface, in light and dark.** A documented design system ([Forge](docs/design-system.md)): IBM Plex type, one accent colour that marks the next step, and light and dark themes that follow the system or a manual switch. The Skill Tree fills the workspace on wide screens; phones open on the List, with the Map one tap away. Accessibility scans (axe) run on every captured screen in both themes.
- **Lessons and Quests.** Knowledge Quests are server-graded quizzes, passed at 4 of 5; a failed Attempt explains each wrong answer without revealing the right one, and the result is announced to screen readers. Practical Quests are real tasks in numbered steps, marked done with an optional reflection. A two-part Boss Quest ends each Adventure.
- **XP and Levels** computed from Completions, so XP can't be earned twice, even from two tabs.
- **Three built-in Starter Trees** (Python, Chess, Guitar; 10 Skills each) that need no AI.
- **AI-built Adventures (optional).** Claude (tested with `claude-sonnet-5-5`) or Gemini builds a Skill Tree from a Goal and a Starting Difficulty; Lessons and Quests are generated the first time a Skill is opened, and a Quest can be regenerated. Lessons come in short sections with lists and examples, and generated quizzes are rejected (then repaired once) if the correct answer is simply the longest option every time. An opt-in setting writes the recommended next Skill in the background so it opens instantly. AI-written content carries a note that it can contain factual mistakes.
- **Made for newcomers.** A welcome explains the app; terms (Adventure, Tier, Verified and so on) have plain explanations that open by tap, click or keyboard; errors sit next to their fields; times are local; keyboard focus is managed.

## Why it isn't a chatbot wrapper

- **The AI fills a structure; the code owns the rules.** The model returns JSON for a fixed schema. Prerequisites, unlocking, grading, XP and Levels are deterministic TypeScript in `src/domain/` that the model never sees or controls.
- **Every answer is checked before it's saved:** schema, a valid Prerequisite graph (no cycles, every Skill reachable), exactly one correct option per question, Rationales that don't give the answer away, no URLs. An invalid answer gets one repair call; a second failure is a typed failure, and nothing invalid is ever stored.
- **Generated once, then it's your data.** Content is saved, so reopening a Skill costs nothing and progress never depends on the model.
- **Controlled cost and failure.** A daily call cap, per-call token and estimated-cost records (`npm run ai:usage`), a timeout, no automatic retries, and specific messages for a rejected key, a billing problem, a rate limit or an unknown model.
- **Tested without the network.** A deterministic `fixture` provider and injected-transport adapter tests cover the whole AI path; real-provider evaluation is a separate, explicit command.

## Architecture

```mermaid
flowchart TD
  B[Browser] --> P["Next.js on Vercel<br/>pages, Server Actions, route handlers"]
  P --> G["Auth gateway<br/>src/server/auth"]
  G --> SA["Supabase Auth<br/>Google or GitHub"]
  P --> U["Use cases<br/>src/server/use-cases<br/>(ownership, validation)"]
  U --> D["Pure domain rules<br/>src/domain<br/>(progression, next step, grading,<br/>graph layout, content validation)"]
  U --> T["Learner-bound transactions<br/>src/server/db"]
  T --> DB[("PostgreSQL (Supabase)<br/>row-level security")]
  U --> AI["AI pipeline<br/>src/server/ai<br/>(structured output, validation, one repair,<br/>database quotas and leases)"]
  AI --> PR{{"Provider: Claude, Gemini,<br/>fixture (tests) or none"}}
  AI --> D
```

- **The domain layer has no framework, database or AI imports**, so its rules are plain unit-tested functions.
- **Ownership is enforced twice:** in the use cases, and by row-level security under a database role that cannot bypass it.
- **The database enforces integrity:** one Completion per Skill (unique constraint), cascading deletes, one current Quest version.
- **The AI is untrusted:** the provider comes from server configuration only, Learner text is delimited in prompts, and every response is validated.

More: [architecture and request flows](docs/ARCHITECTURE.md), the [security model](docs/SECURITY.md), the [design system](docs/design-system.md), the [deployment steps](docs/DEPLOYMENT.md) and the [live verification plan](docs/LIVE_VERIFICATION_PLAN.md), the architecture decisions in [docs/adr/](docs/adr/), the domain terms in [GLOSSARY.md](GLOSSARY.md), and how real AI output is evaluated in [docs/AI_TEST_PLAN.md](docs/AI_TEST_PLAN.md) and [docs/evaluation-reports/](docs/evaluation-reports/).

## Quick start (Windows PowerShell)

Prerequisites: [Node.js 24](https://nodejs.org/), Git and [Docker](https://www.docker.com/) (for PostgreSQL). No account or AI key is needed: set up the database below, turn on the test sign-in, and run `npm run dev`.

```powershell
git clone https://github.com/Pranav921/SkillForge.git
cd SkillForge
npm ci            # installs exactly the locked dependencies (about 2 minutes)
```

**Database (PostgreSQL 17 in Docker; needed for every way of running the app):**

```powershell
npm run db:up                 # starts the local database from compose.yaml
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }   # keeps an existing .env.local
# If .env.local already existed, add these three lines to it instead.
# In .env.local set (local-only values for the Docker database):
#   SKILLFORGE_DATABASE_ADMIN_URL=postgres://postgres:postgres@127.0.0.1:54329/postgres
#   SKILLFORGE_APP_DB_PASSWORD=skillforge-app-local-test-only
#   SKILLFORGE_DATABASE_URL=postgres://skillforge_app:skillforge-app-local-test-only@127.0.0.1:54329/postgres
npm run db:migrate            # applies src/server/db/pg-migrations/ (never run by the app)
npm run db:setup-app-role     # lets the least-privileged skillforge_app role log in
```

The app connects only as `skillforge_app`; the admin URL is for those two commands only. `skillforge-app-local-test-only` is the local-only password the tests also give that role (a role's password is cluster-wide), so running tests never breaks a running dev server. A hosted database uses its own password.

**Sign-in (needed to use the app):** people sign in with Google or GitHub through [Supabase Auth](https://supabase.com/docs/guides/auth). Create a Supabase project, turn on those two providers, add `<your app's address>/**` to its Redirect URLs (for example `http://localhost:3000/**`), and set in `.env.local`:

```
NEXT_PUBLIC_SUPABASE_URL=<your project URL>
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<your publishable key>
```

Signing in uses only the publishable key; never put a secret key there. Account deletion also needs the server-only `SUPABASE_SECRET_KEY` (see Settings). Without the two settings above the app runs, the sign-in page says sign-in isn't configured, and everything else stays closed.

To try the app on your own computer without a Supabase project, use the **test-only** provider, which signs in anyone under any name with no password. Set both lines and run `npm run dev`; it is refused in a production build and on a hosting service.

```
SKILLFORGE_AUTH_PROVIDER=test
SKILLFORGE_AUTH_TEST_ENABLED=1
```

**Production build (needs a Supabase project):** the test sign-in is refused, and `.env.local` must hold all five required settings (`SKILLFORGE_DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `CRON_SECRET`), or protected pages show an error and the log names the missing one. A production server also warns while `SKILLFORGE_DATABASE_ADMIN_URL` is set; remove it after the database commands. `npm run setup:check` reports what is present and whether the database is ready.

```powershell
npm run build     # about 1 minute
npm start         # then open http://127.0.0.1:3000
```

**Development (for changing the code):**

```powershell
npm run dev       # http://127.0.0.1:3000; each page compiles on its first visit (up to ~30 s)
```

- The app never migrates the database: run `npm run db:migrate` after pulling a version with new migrations.
- Without AI, the Goal form explains that AI is off; the three Starter Trees work fully.
- The app listens on 127.0.0.1 only, so only this computer can reach it. Stop it with Ctrl+C.
- macOS and Linux use the same npm commands.

### Reaching it from another device

The app listens only on 127.0.0.1. To deliberately open it to other devices on your network:

```powershell
npm run build
npx next start --hostname 0.0.0.0     # then open http://<this computer's IP>:3000
```

- **Signing in needs HTTPS or localhost.** Session cookies are `Secure`, so over plain `http://<IP>:3000` a sign-in is never kept. Put HTTPS in front (for example `tailscale serve`), and add that address, such as `https://<name>/**`, to the Redirect URLs of your Supabase project.
- The app answers only to `localhost` or an IP address; any other host name gets a 403, which blocks DNS rebinding by hostile websites. To open it by name (for example a Tailscale MagicDNS name), list the name in `SKILLFORGE_ALLOWED_HOSTS`.
- **Warning:** anyone who can reach it and sign in gets their own progress and uses the shared daily AI cap. Never use the test-only auth provider on a server others can reach. `docs/DEPLOYMENT.md` describes a private alternative using Tailscale.

### A separate database for trying things

To try the app without touching your own progress, create another database, migrate it, and point the app at it for this terminal session:

```powershell
docker compose exec postgres createdb -U postgres demo
$env:SKILLFORGE_DATABASE_ADMIN_URL = "postgres://postgres:postgres@127.0.0.1:54329/demo"
npm run db:migrate
$env:SKILLFORGE_DATABASE_URL = "postgres://skillforge_app:skillforge-app-local-test-only@127.0.0.1:54329/demo"
npm run dev       # not npm start: that needs all five production settings and refuses the test sign-in
Remove-Item Env:SKILLFORGE_DATABASE_URL, Env:SKILLFORGE_DATABASE_ADMIN_URL   # back to .env.local
```

## AI configuration (optional, paid)

1. Open your settings file, `.env.local`. If it doesn't exist yet, create it from the example first; never overwrite one that exists:
   ```powershell
   if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }   # keeps an existing .env.local
   notepad .env.local
   ```
2. Set the provider, key and model (Claude is the tested choice), then save:
   ```
   SKILLFORGE_AI_PROVIDER=anthropic
   SKILLFORGE_ANTHROPIC_API_KEY=<your key>
   SKILLFORGE_ANTHROPIC_MODEL=claude-sonnet-5-5
   SKILLFORGE_AI_PRICES={"claude-sonnet-5-5":{"inputPerMTok":2,"outputPerMTok":10}}
   ```
   A real provider needs `SKILLFORGE_AI_PRICES` for its model while the daily spend cap is above 0 (the default is 3.00 USD); without it, AI is unavailable. `.env.local` is git-ignored; never commit a key.
3. Restart the app (`npm run build` and `npm start` again for production).

What to expect with Claude Sonnet 5.5 ($2 / $10 per million input/output tokens):
- with the default effort (`medium`), a Skill took about 17–24 s and a Boss Quest about 28 s in a small benchmark (at `high` effort: about 24–28 s and 43 s); each costs about $0.03–0.04;
- `npm run ai:usage` prints each day's calls, provider-reported tokens and estimated cost. Your provider's billing is the actual charge.

Gemini also works as an alternative (`SKILLFORGE_AI_PROVIDER=gemini`, default model `gemini-3.8-flash`), but its first real run timed out on every call (the account's tier was never confirmed), so it hasn't produced content yet.

**Evaluate real output before relying on it** ([docs/AI_TEST_PLAN.md](docs/AI_TEST_PLAN.md)):

```powershell
npm run evaluate                         # prints the plan and estimated cost; makes no call
$env:SKILLFORGE_EVAL_CONFIRM = "yes"
npm run evaluate                         # at most 20 calls; the first Claude run cost about $0.31
Remove-Item Env:SKILLFORGE_EVAL_CONFIRM
```

<details>
<summary>All settings</summary>

All settings are environment variables read on the server. Apart from the database and sign-in, none is needed to run the app. Put them in `.env.local`, which git ignores; `.env.example` has every one with a placeholder.

| Variable | Default | Meaning |
| --- | --- | --- |
| `SKILLFORGE_DATABASE_URL` | unset (required) | PostgreSQL connection of the least-privileged `skillforge_app` role. The only database setting the app reads. A URL whose host is not loopback must use TLS that verifies the server (see `SKILLFORGE_DATABASE_CA_CERT`); `sslmode=disable`, `allow` and `prefer` are refused. |
| `SKILLFORGE_DATABASE_CA_CERT` | unset | The PEM certificate (or several) of the CA that signed the database server's certificate; Supabase offers it under Database Settings, SSL Configuration. Required for a database host that is not loopback, unless its URL asks for verification against the system's CAs (`sslrootcert=system`, or `sslmode=verify-ca` or `verify-full`). Used by the app and the database commands; ignored for loopback. Several lines are fine, or literal `\n` in place of newlines. Public, not a secret. |
| `SKILLFORGE_DATABASE_ADMIN_URL` | unset | PostgreSQL owner/admin URL, used only by `npm run db:migrate` and `npm run db:setup-app-role`; never by the app. The same TLS rule applies. Local example: `postgres://postgres:postgres@127.0.0.1:54329/postgres` (the `compose.yaml` database; these credentials are local-only). |
| `SKILLFORGE_APP_DB_PASSWORD` | unset | Password `npm run db:setup-app-role` gives the least-privileged `skillforge_app` login. Read only by that command. On the local Docker server use `skillforge-app-local-test-only`: the tests reset the cluster-wide password to that value, so any other local value stops working after a test run. A hosted database uses a strong random value (see `docs/DEPLOYMENT.md`). |
| `SKILLFORGE_TEST_DATABASE_ADMIN_URL` | `postgres://postgres:postgres@127.0.0.1:54329/postgres` | PostgreSQL admin URL the tests use to create a fresh database per test. Start the database with `npm run db:up` first. |
| `SKILLFORGE_ALLOWED_HOSTS` | unset | Extra host names the app answers to, comma-separated and without ports, such as a Tailscale MagicDNS name. `localhost` and IP addresses are always allowed, and on Vercel the deployment's own host names. |
| `NEXT_PUBLIC_SUPABASE_URL` | unset | Your Supabase project URL, for sign-in. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | unset | The project's publishable key. Never a secret key. |
| `SUPABASE_SECRET_KEY` | unset | The project's secret key. Server-only and used only for account deletion; never give it a `NEXT_PUBLIC_` name. Required in a production build; without it in development, deleting an account removes the learning data but not the sign-in account. |
| `CRON_SECRET` | unset | A random value of at least 16 characters. `GET /api/health` requires `Authorization: Bearer <CRON_SECRET>`; Vercel's daily cron sends it. Required in a production build. |
| `SKILLFORGE_AUTH_PROVIDER` | `supabase` | `supabase`, or `test` for the test-only provider. |
| `SKILLFORGE_AUTH_TEST_ENABLED` | unset | Must be `1` for the `test` provider, which is also refused in a production build and on a hosting service. |
| `SKILLFORGE_AI_PROVIDER` | `none` | `none`, `gemini`, `anthropic` or `fixture`. |
| `SKILLFORGE_GEMINI_API_KEY` | unset | Required for `gemini`. |
| `SKILLFORGE_GEMINI_MODEL` | `gemini-3.8-flash` | Gemini model. |
| `SKILLFORGE_GEMINI_THINKING_LEVEL` | `low` | How much Gemini thinks: `low`, `medium` or `high`. `default` sends no level, for models without thinking levels. Any other value makes Gemini unavailable. |
| `SKILLFORGE_ANTHROPIC_API_KEY` | unset | Required for `anthropic`. |
| `SKILLFORGE_ANTHROPIC_MODEL` | unset | Required for `anthropic`; there is no default model. Tested: `claude-sonnet-5-5`. |
| `SKILLFORGE_ANTHROPIC_EFFORT` | `medium` | How much effort Claude puts into an answer: `low`, `medium`, `high`, `xhigh` or `max`. `default` sends no effort, so Anthropic's own default applies. Any other value makes Anthropic unavailable. |
| `SKILLFORGE_AI_DAILY_CAP` | `150` | Maximum provider calls per UTC day for the whole site (all Learners). A whole number, 0 or more; `0` refuses every call. |
| `SKILLFORGE_AI_DAILY_CAP_PER_LEARNER` | `25` | Maximum provider calls per Learner per UTC day. |
| `SKILLFORGE_AI_DAILY_BUDGET_USD` | `3.00` | Maximum **estimated** spend per UTC day for the whole site, in USD (a decimal). `0` refuses every call. While it is above 0 (the default), a real provider needs a price for its model in `SKILLFORGE_AI_PRICES`, or AI is unavailable (a configuration message is logged). The figure is an estimate from reported tokens, never a bill. |
| `SKILLFORGE_AI_MAX_CONCURRENT_PER_LEARNER` | `1` | Generations one Learner can run at the same time. A busy request is told so and sends nothing. |
| `SKILLFORGE_AI_MAX_CONCURRENT` | `3` | Generations running at the same time across the whole site. |
| `SKILLFORGE_AI_DISABLED` | unset | Set to `1` to make AI unavailable everywhere at once. `0` or unset leaves it on; any other value also pauses AI and logs a warning. Starter Trees keep working. |
| `SKILLFORGE_AI_PREFETCH` | unset (off) | Set to exactly `next-skill` to write the Lesson and Quest of the one recommended next Skill in the background while you study the current one, so opening it is instant. Any other value is off. It makes paid calls for content you may not open; each call takes the same reservation, concurrency slot and content lease as any other, and counts toward every limit. Leave it off in production. |
| `SKILLFORGE_AI_TIMEOUT_MS` | `60000` | Timeout of one AI call. The slowest Claude call so far took about 43 s (a Boss Quest at effort `high`); 120000 leaves ample room. |
| `SKILLFORGE_AI_MAX_OUTPUT_TOKENS_OUTLINE` | `8000` | Output limit for outline calls. Thinking tokens count toward all three limits. |
| `SKILLFORGE_AI_MAX_OUTPUT_TOKENS_SKILL_CONTENT` | `12000` | Output limit for Skill content calls. |
| `SKILLFORGE_AI_MAX_OUTPUT_TOKENS_BOSS_QUEST` | `16000` | Output limit for Boss Quest calls. |
| `SKILLFORGE_AI_PRICES` | unset | JSON of USD prices per million tokens, per model id, used for cost estimates and the spend cap. Required for a real provider while the cap is above 0, for example `{"claude-sonnet-5-5":{"inputPerMTok":2,"outputPerMTok":10}}`. |
| `SKILLFORGE_AI_FIXTURE_ENABLED` | unset | Test-only flag; `fixture` also needs it set to `1`. |
| `SKILLFORGE_OFFER_SAMPLE` | unset | Set to `1` to list the sample tree outside production (browser tests). |
| `SKILLFORGE_DIST_DIR` | `.next` | Build folder, so a second dev server can run beside the first. |
| `SKILLFORGE_EVAL_CONFIRM` | unset | See the evaluation steps under [AI configuration](#ai-configuration-optional-paid). |
| `SKILLFORGE_EVAL_SET` | unset | Unset runs the initial evaluation set; `full` runs the full set. |
| `SKILLFORGE_EVAL_KEEP_RAW` | unset | Set to `1` to keep raw evaluation responses in `evaluation-raw/` (git-ignored). |
| `SKILLFORGE_DEV_CACHE` | unset | Set to `off` to turn off the dev server's file cache (browser tests). |
| `SKILLFORGE_SCAN_SENTINEL` | unset | Test value `scripts/scan-client-secrets.mjs` looks for in the build output. |

There is no fallback between providers. The `fixture` provider is test-only, and is refused in production builds and hosted environments.

### AI usage limits

Every provider call, including the one repair call, first takes one unit from the database-backed limits, which hold across every server instance: the emergency pause, the site's daily call cap, the site's daily estimated spend, and the Learner's daily call cap (all per UTC day). Generations also take a concurrency slot and, for a Skill or Boss Quest, a lease on that content so simultaneous first opens cost one provider call. Slots and leases expire on their own. When a limit stops a request, the page says which kind of limit it was and that Starter Trees still work. `npm run ai:usage` reports calls and **estimated** spend per day, for the site and per Learner id.

To pause AI for everyone without a redeploy, run this in the Supabase SQL editor (or any owner connection):

```sql
UPDATE skillforge.ai_control SET disabled = true;   -- pause
UPDATE skillforge.ai_control SET disabled = false;  -- resume
```

`SKILLFORGE_AI_DISABLED=1` does the same from the environment.

</details>

## Back up your progress

Your progress lives in the PostgreSQL database (the Docker volume of `compose.yaml` locally).
- **Back up** (works in Windows PowerShell and PowerShell 7; the dump is written inside the container, never redirected through the shell). Do this before pulling a new version, then run `npm run db:migrate`:
  ```powershell
  docker compose exec -T postgres pg_dump -U postgres -Fc -f /tmp/skillforge.dump postgres
  docker compose cp postgres:/tmp/skillforge.dump ./skillforge-backup.dump
  ```
- **Restore:**
  ```powershell
  docker compose cp ./skillforge-backup.dump postgres:/tmp/skillforge.dump
  docker compose exec -T postgres pg_restore -U postgres --clean --if-exists -d postgres /tmp/skillforge.dump
  ```
- `npm run db:down` keeps the volume; `docker compose down -v` deletes it, so back up first.

## Testing

```powershell
npm run db:up                     # the tests need the local PostgreSQL
npm test                          # unit and use-case tests (Vitest)
npm run typecheck
npm run lint
npm run build
npm run scan:secrets              # builds with sentinel secrets and checks the browser bundle
npx playwright install chromium   # once per machine, before the first browser test run
npm run test:e2e                  # Playwright browser tests, about 35–45 minutes
```

GitHub Actions (`.github/workflows/ci.yml`) runs the same checks on pull requests and on pushes to `main` and `public-release`, with no secret and no paid key.

- `npm test` also runs PostgreSQL tests against a local PostgreSQL 17 in Docker. Start it with `npm run db:up` (stop it with `npm run db:down`; the data volume stays). If it isn't running, the test run fails and says so. The browser servers use their own databases, `skillforge_e2e` and `skillforge_e2e_ai`, which `e2e/reset-db.mjs` drops, recreates and migrates before each server starts. `npm run ai:usage` reads the usage tables with `SKILLFORGE_DATABASE_ADMIN_URL` (the app role cannot read them).
- The browser suite starts its own two development servers (AI off on port 3100, the test-only `fixture` provider on port 3101), each with its own database. Close other apps using those ports first.
- It includes axe accessibility scans, keyboard-only and reduced-motion checks, and several screen sizes and zoom levels.
- No test uses the network, an API key or your database.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `npm start` says the port is in use | Another app uses port 3000: `npm start -- --port 3001`. |
| A page takes ~30 s in `npm run dev` | Normal on first visit; the dev server compiles each page once. Production (`npm start`) is fast. |
| The Goal form says AI is unavailable | No provider is configured, or a setting is missing; check `.env.local` and restart. The server log says which setting. |
| "The AI service rejected SkillForge's API key" | Check `SKILLFORGE_ANTHROPIC_API_KEY` in `.env.local`, then restart. |
| "The AI account has a billing problem" | Check credits or the spending limit in your provider's console. |
| Browser tests fail with "Executable doesn't exist" | Run `npx playwright install chromium` once. |
| Browser tests fail because a port is busy | Stop whatever uses ports 3100 and 3101 (including a running `npm run dev` on those ports). |
| You want a fresh start | Stop the app, back up, then `npm run db:down`, `docker compose down -v`, `npm run db:up`, `npm run db:migrate`, `npm run db:setup-app-role`. |

## License

[MIT](LICENSE). Dependencies keep their own licenses.

## Limitations

- **A small daily AI allowance on the live site.** Each person gets 6 AI calls a day and the whole site 20, with an estimated spending cap of $0.50 a day (UTC days). Building an Adventure usually takes one call, and each Skill or Boss Quest one more the first time it's opened (a repair call counts too). When a limit is reached, the page says so and Starter Trees keep working.
- **Only production is configured.** Preview deployments of other branches are private to the owner and have no database: the free plan has no room for a separate staging one. There is no general rate limit, and no strict script or style Content Security Policy ([docs/SECURITY.md](docs/SECURITY.md)).
- **AI-generated content can contain factual mistakes.** Claude produced valid content for all 3 normal Goals of a small evaluation (and correctly refused a vague one) and taught an Adventure end to end, but a chess Lesson stated a wrong pawn structure; a prompt change fixed it in a small sample. Quiz distractors and Lesson formatting improved with measured prompt changes, but distractor quality still varies. Check important facts against a trusted source.
- **Free-plan hosting** pauses an idle database and keeps no backups ([docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#free-plan-limits)).
- **Self-reported Practical Quests** rely on the learner's honesty.

## How it was built

I designed SkillForge: the product, the specifications, the domain glossary, the architecture rules and every acceptance criterion. The code was implemented through an AI-assisted, ticket-driven workflow ("efficient-dev"): coding agents built each approved ticket, then deterministic checks (types, lint, unit and browser tests, build, a secret scan) and an independent read-only reviewer decided whether it was ready; milestones added a screenshot-based UI review. Not every run passed first time. The first version took 167 recorded workflow runs (2026-11-24 to 2026-12-01: 101 ended ready, 52 needed attention, 13 were blocked and 1 awaited a milestone verification). The move to PostgreSQL and Supabase took 29 (2026-12-06 to 2026-12-07), and the interface redesign took 95 to reach its release candidate (2026-12-19 to 2026-12-25: 33 ready, 55 needed attention, 2 blocked and 5 awaited a milestone verification). The problems they raised were diagnosed and fixed in later runs. The internal tickets, run records and agent instructions are kept out of this public repository.
