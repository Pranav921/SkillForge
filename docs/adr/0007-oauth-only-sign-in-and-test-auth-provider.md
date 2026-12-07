# Sign in with Google or GitHub only, with a test-only auth provider

People sign in through Supabase Auth with Google or GitHub (PKCE, server-side cookies). There are no passwords or email links: Supabase's built-in email service is rate-limited and not meant for production, and running SMTP is infrastructure this project does not need. A Learner's id is the verified Auth user id; SkillForge stores no email, name or avatar.

Local development and automated tests use a `test` auth provider that signs in any name, so they need no accounts, keys or network. It is honoured only with an explicit test flag, and is refused in a production build and on hosting platforms, as the `fixture` AI provider is.

## Consequences

- People need a Google or GitHub account.
- The real OAuth round trip cannot be tested automatically; it is part of the live verification plan.
- Because session cookies are `Secure`, signing in outside local development needs HTTPS.
- This replaces the anonymous sessions that [ADR-0002](0002-learner-ownership-from-day-one.md) expected for a public deployment.
