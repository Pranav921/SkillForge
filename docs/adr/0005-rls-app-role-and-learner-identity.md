# Row-level security under a least-privileged role, with a transaction-local Learner

The app connects only as `skillforge_app`, a role that owns nothing and cannot bypass row-level security (RLS). Every query for a Learner runs in a transaction that first calls `set_config('skillforge.learner_id', <verified user id>, true)`, and policies compare ownership with that value. The use cases still filter by ownership; RLS is the second layer, so one forgotten filter does not expose another person's data.

The setting is transaction-local, so it works with transaction pooling and cannot leak to the next borrower of a connection. With nothing bound, queries return no rows.

## Consequences

- The owner role bypasses RLS and is used only for migrations and the owner's maintenance, never by the running app.
- Policies on child tables check ownership through the parent. They must be written as once-per-query subqueries: per-row joins were measurably slow (migration `0002`).
- Foreign-key checks bypass RLS, so write policies also verify every referenced parent.
- Tests connect as `skillforge_app` against real PostgreSQL, so RLS is exercised rather than assumed.
- No AI provider is called while a transaction is open.
- Rejected: Supabase's Data API with `auth.uid()` policies, which would expose tables to browsers and split the data rules between client and server.
