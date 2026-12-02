# One Next.js application in TypeScript, no separate Python backend

SkillForge is a single Next.js (App Router) application written in TypeScript throughout, even though the original brief listed Python/FastAPI as a preference. One language lets the AI output schemas, graph validation and UI share the same types; one `package.json` lets the efficient-dev workflow detect every check (Vitest, tsc, eslint, Playwright) without overrides; and one app deploys to Vercel's free plan without a credit card. The domain rules (graph validation, progression, XP) live in plain TypeScript modules with no framework imports, so they can be unit-tested and explained on their own.

## Considered Options

- **Next.js frontend + FastAPI backend**: rejected. Types would be defined twice (Pydantic and TypeScript) or need OpenAPI code generation; there would be two toolchains to verify, and efficient-dev ignores Python checks whenever `package.json` sits at the repo root; local development needs two processes plus CORS or a proxy; and free, card-less hosting for FastAPI is weaker (Render's free tier takes about a minute to wake, and running FastAPI alongside Next.js on Vercel's free plan was unconfirmed).
