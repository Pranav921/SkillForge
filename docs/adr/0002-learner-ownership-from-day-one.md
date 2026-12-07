# Every Adventure belongs to a Learner, enforced on the server

_The ownership rule stands. The deployment plan below (anonymous sessions on hosted libSQL) is superseded by [ADR-0004](0004-supabase-and-vercel.md) and [ADR-0007](0007-oauth-only-sign-in-and-test-auth-provider.md)._

Although a local install has exactly one Learner, every Adventure (and everything inside it) is owned by a Learner record from the first migration, and every server-side read and write is filtered by the Learner the server resolved. This lets a future public demo give each browser its own anonymous Learner on a hosted libSQL database (Turso) without a second storage implementation and without retrofitting every query.

## Consequences

- The server never trusts a Learner ID supplied by the client (form field, query string, request body or readable cookie value). It resolves the Learner itself: locally, the single default Learner; in a public deployment, from an anonymous session.
- Anonymous sessions in a public deployment must be identified by an unguessable, server-generated token held in an `httpOnly`, `Secure`, `SameSite` cookie, which the server maps to a Learner.
- Accessing an Adventure owned by another Learner behaves as if it does not exist.
- Rejected alternatives: browser-only storage (IndexedDB) for the demo, which would mean a second persistence implementation; and a read-only demo, where visitors could not actually play.
