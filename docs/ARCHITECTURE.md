# SkillForge architecture

One Next.js application (App Router, Node.js runtime) in front of PostgreSQL, running on Vercel with Supabase at [skillforge-quests.vercel.app](https://skillforge-quests.vercel.app) since 2026-12-07. It also runs locally with Docker PostgreSQL.

```mermaid
flowchart TD
  B[Browser] -->|HTTPS| V["Vercel: Next.js<br/>src/proxy.ts (Host check, session refresh, no-store)"]
  V --> P["Pages (React Server Components),<br/>Server Actions, route handlers"]
  P --> G["Auth gateway<br/>src/server/auth<br/>(who is asking)"]
  G -->|OAuth with PKCE, token verification| SA["Supabase Auth"]
  SA --> O["Google / GitHub"]
  P --> U["Use cases<br/>src/server/use-cases<br/>(ownership, validation)"]
  U --> D["Pure domain rules<br/>src/domain<br/>(progression, grading, graph layout,<br/>content validation)"]
  U --> T["Learner-bound transactions<br/>src/server/db"]
  T -->|"role skillforge_app,<br/>transaction pooler"| DB[("Supabase PostgreSQL<br/>schema skillforge<br/>row-level security")]
  U --> AI["AI pipeline<br/>src/server/ai<br/>(structured output, validation, one repair)"]
  AI --> Q["Quotas, slots and leases<br/>(SECURITY DEFINER functions)"]
  Q --> DB
  AI --> PR{{"Claude, Gemini,<br/>fixture (tests) or none"}}
  CRON["Vercel cron, daily"] -->|"Bearer CRON_SECRET"| H["GET /api/health"]
  H --> DB
```

## Layers

| Layer | Where | Rule |
| --- | --- | --- |
| Domain | `src/domain/` | Pure functions. No framework, database, auth or AI imports. |
| Use cases | `src/server/use-cases/` | Take a context that already names the Learner. Check ownership and validate input. |
| Persistence | `src/server/db/` | Every Learner query runs in a transaction that first binds the Learner id. SQL migrations are the source of truth. Applied migrations are immutable, so their comments describe the code as it was when they were written; the SQLite migrations they replaced have since been removed. |
| Auth | `src/server/auth/` | Verifies the session. Authorization stays in the use cases and the database. |
| AI | `src/server/ai/` | Provider chosen by server configuration only. Output is untrusted until validated. |
| Web | `src/app/` | Pages, actions and routes. Each one re-verifies the session; the proxy is not a gate. |

XP and Levels are never stored. They are computed from Completions, and a unique constraint allows one Completion per Skill and per Boss Quest part.

## Request flows

### Sign-in

```mermaid
sequenceDiagram
  participant B as Browser
  participant N as Next.js
  participant S as Supabase Auth
  participant G as Google or GitHub
  B->>N: Server Action: continue with a provider
  N->>N: check Host and Origin, sanitize `next`
  N-->>B: redirect to Supabase (PKCE verifier in a cookie)
  B->>S: authorize
  S->>G: OAuth
  G-->>S: identity
  S-->>B: redirect to /auth/callback?code=…
  B->>N: GET /auth/callback
  N->>S: exchange the code for a session
  N-->>B: httpOnly session cookies, redirect to `next`
```

On the first authenticated request the server creates a `learner` row whose id is the verified user id. SkillForge stores no email, name or avatar.

### Quest submission

1. The browser calls a Server Action with the Skill, the Quest version and the chosen options.
2. The auth gateway verifies the token. A signed-out request stops here, before the database.
3. The use case loads the Skill through the Learner's own Adventure. Another Learner's id reads as "not found".
4. The domain rules grade the answers. The client never receives the answer key before grading.
5. A passing result writes the Attempt and the Completion in one Learner-bound transaction, holding a share lock on the Skill row so a Regeneration cannot swap the Quest underneath. Row-level security checks every row again.
6. If two tabs pass at once, the unique constraint lets one win; the other re-reads in a new transaction and reports "already Completed".

### Generation (first open of a Skill)

```mermaid
sequenceDiagram
  participant P as Skill page
  participant DB as PostgreSQL
  participant AI as Provider
  P->>DB: load the owned Skill (short transaction)
  P->>DB: take the content lease skill:<id>
  Note over P,DB: another request holding it means: poll, never call the provider
  P->>DB: take a concurrency slot
  P->>DB: reserve one call (pause flag, daily caps, estimated spend)
  P->>AI: structured-output call (no transaction open)
  P->>DB: record usage
  P->>P: validate; if invalid, reserve and send one repair call
  P->>DB: save Lesson and Quest in one transaction
  P->>DB: release the slot and lease (both also expire)
```

Building an Adventure from a Goal (`POST /api/adventures/generate`) follows the same pipeline without a content lease, and nothing is saved until the whole outline is valid. The four routes that can call a provider allow 300 seconds (`maxDuration`).

## Decisions

See [adr/](adr/). Security rules are in [SECURITY.md](SECURITY.md), and hosting steps in [DEPLOYMENT.md](DEPLOYMENT.md).
