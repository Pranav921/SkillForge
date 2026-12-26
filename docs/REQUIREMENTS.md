# SkillForge requirements: discovery record

Decisions reached in requirements discovery, building on the original project brief (kept private). Terms follow [GLOSSARY.md](../GLOSSARY.md); architecture decisions are in [docs/adr/](adr/). This record feeds the spec; it is not the spec.

**Status:** All three rounds approved on 2026-11-24. The Anthropic Claude API was added the same day as an optional paid provider. Next: write the spec. No scaffolding, dependency installs or implementation until the plan is approved.

## Product rules (Round 1)

- **Prerequisites** are AND-only: a Skill is Available once all its Prerequisites are Completed. Self-reported Completions count.
- **One Quest per Skill.** The AI picks Knowledge or Practical per Skill to fit the subject. There is no ratio rule, and the Learner cannot switch a Quest's type.
- **XP:**
  - Each Skill has a Tier from 1 to 3, set by the AI, and code maps Tiers to fixed XP (initially 100, 150 and 200).
  - Self-reported Completions earn full XP.
  - The Learner's Level comes from total XP across all Adventures.
  - XP is always derived from Completions, so deleting an Adventure removes its XP.
- **Boss Quest:**
  - It unlocks when every Skill is Completed.
  - It has a cumulative knowledge part (Verified) and a capstone practical part (Self-reported).
  - Finishing both parts makes the Adventure Conquered and awards a fixed bonus (initially 500 XP).
- **Lessons:**
  - Each is AI-written, 200–400 words: an explanation, objectives and a worked example, plus suggested search phrases.
  - The AI never produces URLs. Starter Trees may include hand-checked links.
- **Two-stage generation**, with generated content persisted ([ADR-0003](adr/0003-two-stage-ai-generation.md)):
  - Generated Lessons and Quests are always available without further AI calls.
  - An AI outage never blocks existing content or progress on other Skills.
- **Regeneration:**
  - "Regenerate Quest" is available on uncompleted Skills only.
  - It never creates duplicate XP or changes progression.
  - Earlier Attempts are kept and stay distinguishable by the Quest version they were made against.
- **Creating an Adventure:**
  - The Learner enters a Goal (required, up to 120 characters), a Starting Difficulty (required), and optional background and aim (up to 300 characters).
  - The AI may return a structured refusal ("too vague", "not a learnable skill", "unsafe"), which is shown in place of a tree.
- **MVP scope:** the MVP is done when the full app runs locally with one command. Public deployment is outside milestones M0–M6 and needs separate approval after the local MVP is verified. Until then, no hosted authentication, anonymous browser sessions or hosted database configuration is built. The later public release added sign-in and hosted configuration ([ADR-0004](adr/0004-supabase-and-vercel.md)); the owner approved deploying it, and it went live on 2026-12-07.

## Architecture (Round 2)

- **One Next.js app in TypeScript** ([ADR-0001](adr/0001-consolidated-nextjs-typescript.md)):
  - Graph validation, progression and XP rules are framework-free domain functions that can be tested on their own.
  - There is no Python in the MVP.
- **Persistence:**
  - PostgreSQL with Drizzle and committed, hand-written SQL migrations, run by a command and never by the app ([ADR-0004](adr/0004-supabase-and-vercel.md)).
  - Local development and tests use PostgreSQL in Docker; a hosted deployment uses Supabase. Row-level security applies to the app's role ([ADR-0005](adr/0005-rls-app-role-and-learner-identity.md)).
- **Learner ownership** ([ADR-0002](adr/0002-learner-ownership-from-day-one.md)):
  - Every Adventure belongs to a Learner, and server-side queries enforce that ownership.
  - The server never trusts a Learner ID sent by the client.
  - A Learner is a person signed in with Google or GitHub ([ADR-0007](adr/0007-oauth-only-sign-in-and-test-auth-provider.md)). There are no anonymous sessions.
- **AI providers:** there are four, and the provider is chosen only by server configuration, never by a request or the UI.
  - **`none`** is the default and needs no configuration at all. It offers Starter Trees only, and free-text Goals are disabled with an explanation.
  - **`gemini`** is free-tier generation, used when available.
  - **`anthropic`** is optional, paid Claude API generation. It is active only when the project owner explicitly sets this provider together with their own API key and a model name. It has no default model.
  - **`fixture`** serves recorded responses for automated tests only. It must be impossible to enable in a production deployment.
- **One pipeline for every provider:**
  - All providers share the same generation, validation and persistence logic through the Vercel AI SDK. Only the model client differs.
  - The schemas sent to a provider use a JSON-schema subset that both Gemini and Anthropic accept. Our own validation enforces every rule regardless of provider.
  - A refusal from the provider, output cut off at the length cap, a rate limit or a timeout all count as a failed generation. Such output is never parsed as partial content.
- **Configuration:** model names and provider settings (timeouts, output caps, the daily cap, per-model prices for cost estimates) are set in server configuration.
- **No automatic fallback between providers.** A failed or rate-limited free provider never triggers a paid one. Switching providers is a manual configuration change.
- **API keys:**
  - They live only in server-side environment configuration (`.env.local`, excluded from git).
  - They never appear in the repository, client bundles, logs, error messages or evaluation reports.
- **Authorization:**
  - All automated checks, including unit, integration and browser tests and every efficient-dev run, use `fixture` and never call a real provider.
  - Any real-provider call during development, whether a smoke test or an evaluation run, needs the project owner's explicit authorization first. Paid calls always need it.
- **Not in the MVP:** Ollama and any other provider integration.
- **AI guards:**
  - A maximum output length per call.
  - One validation-repair retry. If that also fails, the Learner is offered a retry or a Starter Tree.
  - A configurable daily call cap and a configurable daily estimated-spend cap (`SKILLFORGE_AI_DAILY_BUDGET_USD`), both stored in the database.
  - Configurable timeouts.
  - Cancelling a generation also tries to abort the underlying AI call.
  - Generation is a synchronous request with a progress screen. There is no job queue.
- **Cost honesty:**
  - The call cap limits the number of calls, not dollars. The spend cap is an estimate from reported tokens, not a bill.
  - A hard dollar ceiling only comes from the provider: either a free tier with no billing enabled, or a spending limit or prepaid credit set in the provider's console.
  - A Gemini key in a Google Cloud project with billing enabled is billed.
  - For `anthropic`, the dollar ceiling is a spend limit, or prepaid credit with auto-reload off, set in the Claude Console.
- **Public deployment:**
  - It must stay possible on zero-subscription hosting (Vercel Hobby plus Supabase Free).
  - AI generation stays disabled there until the owner approves enabling it with the usage limits ([ADR-0006](adr/0006-database-backed-ai-limits-and-leases.md)) in place.
- **Bootstrap (Milestone 0):**
  - Done in the main session, outside efficient-dev, only after the plan is approved.
  - Install only what the foundation needs.
  - Any later dependency must be justified in its ticket and approved before installation.
  - The project owner approves the initial commit.
- **Approved defaults:**
  - Tailwind CSS for styling.
  - React Flow, with node positions computed in code.
  - Zod for validating AI output.
  - Progression computed on the server, deterministically, from Completions.
  - Vitest for unit and integration tests, and Playwright with the `fixture` provider for browser tests.
  - Lesson Markdown rendered with raw HTML disabled.
  - API keys read only on the server.

## Learning experience (Round 3)

### Knowledge Quests

- **Format:**
  - Exactly 5 questions per Knowledge Quest, and exactly 10 in the Boss Quest's knowledge part.
  - 4 options per question, with exactly one correct.
  - Passing takes 80% (4 of 5, or 8 of 10). Retries are unlimited.
- **Rationales:**
  - Every option carries a one-line Rationale.
  - A wrong option's Rationale explains why that option is wrong, without identifying or pointing to the correct option. Validation checks this wherever it can be checked deterministically. For example, a wrong option's Rationale must not contain the correct option's text.
- **Feedback:**
  - After a failed Attempt the Learner sees their score, which questions they got wrong, and the Rationale for each option they picked. The correct option is never shown.
  - After a passing Attempt, every correct answer and Rationale is shown.
- **Shuffling and grading:**
  - Each new Attempt shuffles both question order and option order.
  - Grading uses stable question and option identities, never the positions shown on screen.
  - An Attempt records the order shown, the options chosen, the score and the Quest version.
- **Attempt history:** the Quest screen lists every Attempt with its date and score. Attempts on a Quest version that was later regenerated are tagged "earlier version".

### Practical Quests

- "Mark as done" requires an explicit confirmation that the Completion is Self-reported and permanent.
- A reflection is optional, up to 1,000 characters, saved with the Completion and shown on the Skill afterwards.

### Drafts and progress

- Unsubmitted quiz selections and unfinished reflections are kept in browser storage only. Losing a draft never loses progress.
- Submitted Attempts and Completions are stored in the database.

### Editing

- **Allowed:**
  - renaming an Adventure
  - editing a Skill's name and description
  - deleting an Adventure, after a confirmation that says how much XP will be removed
- **Not in the MVP:**
  - adding or removing Skills or Prerequisites
  - editing Lessons or Quests
  - changing an Adventure's Goal or Starting Difficulty
  - un-completing a Skill: Completions are permanent
- An Adventure started from a Starter Tree is an independent copy.

### Progression and dashboard

- **Level curve:** Level L needs 100 × L × (L − 1) total XP. It's a tunable constant. A typical 12-Skill Adventure, Boss included, reaches about Level 5.
- **Dashboard:** each Adventure card shows its Goal, completion percentage, a Conquered badge and when it was last played. The sidebar (or, on phones, the top bar) always shows the Learner's Level and XP progress.
- **Generation on first open:**
  - A Skill's Lesson and Quest are generated together the first time it is opened.
  - Regenerate Quest uses the stored Lesson as context.
  - Boss Quest content is generated when the Boss Quest unlocks.

### Starter Trees

- **Three Starter Trees:**
  - **Python:** mostly Knowledge Quests
  - **Chess:** mixed
  - **Guitar:** mostly Practical Quests
- Each is at Beginner level, with 10 Skills plus a Boss Quest, fully written: Lessons, Quests and Rationales.
- **How they're made:**
  - Drafted with Claude Code during development, at no app API cost.
  - Committed as data files.
  - Validated by an automated test that uses the same validators as AI output.
- The project owner reviews the learning content before release.

## AI evaluations (Round 3)

- **When it runs:** it's a manual script only. It never runs inside efficient-dev's implementation checks or any other automatic pipeline.
- **Inputs:**
  - The default set is 4 Goals: 3 normal and 1 adversarial (a vague Goal). The full set (`SKILLFORGE_EVAL_SET=full`) is 8: 6 normal and 2 adversarial (a vague Goal and an unsafe Goal).
  - For each normal Goal, it generates the outline plus the content for 2 sample Skills.
  - A default run makes at most 20 provider calls, and a full run at most 40, all counted against the daily cap.
- **Authorization:**
  - Before making any calls, the script states the provider, the model, the maximum number of calls and, for a paid provider, an estimated cost. It waits for explicit confirmation.
  - Running against a paid provider requires the project owner's explicit authorization.
  - The script never switches to another provider.
- **Reports:**
  - Each run produces a dated Markdown report under `docs/evaluation-reports/`, which is committed.
  - Every input's outcome is recorded accurately, including failures, timeouts and refusals.
  - An interrupted run still writes a partial report, clearly marked incomplete.
- **Two kinds of result, kept separate:**
  - **Structural validity:** automated and deterministic (schema, graph rules, counts, answer keys, Rationale leaks, refusals).
  - **Educational content quality:** not automatically assessed. The report has space for manual review notes, and that manual review is part of every evaluation.
- **Limits of automated checks:** they detect structural errors and some answer leaks. They can't guarantee factual accuracy or correct answer keys, and can't catch every semantic hint.
- **Metrics:** latency, token usage and estimated cost, computed from a configured per-model price. The report says "free tier" where that applies, and "unknown" where the provider doesn't report usage.
- **What reports must not contain:** credentials, personal information or raw prompts. Raw responses kept for debugging go in a folder excluded from git.
- **Not in the MVP:** quality scoring by a second AI acting as judge.

## Accessibility (Round 3)

- **Target:** WCAG 2.2 AA on the Adventures Dashboard, the Skill Tree and the Quest Details screen.
- **List view:**
  - Shows the Skill Tree in Prerequisite order, grouped by Skill state.
  - Fully keyboard-operable.
  - The default view on narrow screens.
- **Graph and motion:**
  - Graph nodes can be reached by keyboard and have descriptive labels.
  - Skill state is never shown by color alone.
  - All motion respects the operating system's reduced-motion setting.
- **Automated checks:** axe accessibility checks run inside the Playwright tests for each screen, using `@axe-core/playwright` as a dev dependency.
- **Manual verification before release:**
  - a keyboard-only run-through
  - a screen-reader spot check with NVDA, which is free on Windows
  - a reduced-motion check
- **Screen sizes:** desktop comes first. Tablets and phones get a usable layout.

## Visual direction (Round 3)

- **Theme:** Forge, described in [`design-system.md`](design-system.md) (ADR [0008](adr/0008-forge-design-system.md)).
  - Light and dark themes follow the system, with a System / Light / Dark override kept in the browser.
  - IBM Plex Sans for text, IBM Plex Mono for numbers.
  - One accent (ember) marks the next action only. Flat surfaces: no gradients, glows or shadows in the page flow.
  - Lines between Completed Skills turn green as Prerequisites are Completed.
- **Feedback moments** (kept, played once, with no looping motion):
  - an animated XP counter when a Skill is Completed
  - a highlight on newly Available Skills
  - a level-up dialog
  - a Conquered celebration
- **No sound.**
- **Building blocks:** standard HTML controls styled with Tailwind, CSS-only animations and `lucide-react` icons. No component library or animation library.
- **Priorities:** usability and readability come before visual effects.

## Cross-cutting constraints

- The app is fully usable without any AI API key, using Starter Trees.
- There are no mandatory infrastructure costs, subscriptions or card-backed services. AI usage is optional.
- Complexity stays proportional to a new-grad portfolio project: no new architecture, abstractions or services without a concrete problem to solve.

## Open items (not blocking the spec)

Decide these when the AI milestone starts:
- **Gemini:** choose the model, and confirm that getting a free-tier key needs no card.
- **Anthropic model:** you name it explicitly, since there is no default.
- **Anthropic structured output:** confirm that the AI SDK's Anthropic provider gets structured output in a way current Claude models accept. Some newer Claude models reject a request that forces the model to call a specific tool.
- **Anthropic refusal fallback:** decide whether to enable Anthropic's server-side refusal fallback. It stays within paid Claude models, so it isn't a free-to-paid fallback, but it can change which model, and which price, serves a request.

Hosting and sign-in are decided ([ADR-0004](adr/0004-supabase-and-vercel.md), [ADR-0007](adr/0007-oauth-only-sign-in-and-test-auth-provider.md)). The live site has AI on, with small daily limits. Still open: abuse protection beyond the AI limits.

## Before release (owner sign-off)

- Review the Starter Tree learning content.
- Do the manual accessibility verification.
- Run the AI evaluation and review its report. A paid provider needs authorization.
- Confirm every milestone gate (M1–M5) passed: feature-level verification plus an independent review. Then run the final integration and regression verification in M6.
