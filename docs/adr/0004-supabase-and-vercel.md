# Host on Vercel with Supabase PostgreSQL and Auth

SkillForge is prepared to run on Vercel (Hobby) with Supabase (Free) for PostgreSQL 17 and sign-in. The app is multi-user, so it needs authentication, a database that several serverless instances share, and database-enforced limits. Supabase provides the first two at no cost, and Vercel runs this Next.js app without changes to its build. SQLite is removed: there is one persistence implementation, PostgreSQL, also used locally and in tests.

This supersedes the deployment plan in [ADR-0002](0002-learner-ownership-from-day-one.md)'s consequences (anonymous sessions on hosted libSQL) and the earlier `docs/DEPLOYMENT.md`, which recommended a private machine or a single container with a volume. ADR-0002's ownership rule stands.

## Consequences

- No module may hold request identity: one instance serves several requests at once.
- Connections go through Supabase's transaction pooler with prepared statements off, using postgres.js.
- Functions have 300 seconds, and background work after a response is best-effort within it.
- Migrations are run by the owner or a manually started job, never by the app.
- The free plans pause an idle database, have no backups and restrict Vercel to non-commercial use.
- Rejected: a single container with a SQLite volume (no sign-in, one instance, monthly cost) and Turso (a second dialect with no auth).
