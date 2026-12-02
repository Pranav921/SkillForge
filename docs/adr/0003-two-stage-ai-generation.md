# AI generation happens in two stages, and generated content is persisted

Generating an Adventure takes two kinds of AI call. The first produces only the Skill Tree outline (Skills, Prerequisites, objectives, Tiers, Quest types and the Boss Quest outline), and nothing is saved until it passes validation. The second runs the first time the Learner opens a Skill: it produces that Skill's Lesson and Quest, which are validated and then persisted. After that the content is only ever read from the database, so an AI outage never blocks previously generated content or progress on other Skills. Starter Trees are fully authored in advance and never need AI.

We rejected generating the whole tree, with every Lesson and Quest, in one call. On free or local models that call is slow (minutes), more likely to come back malformed, and a single bad quiz would fail the entire tree.

## Consequences

- Opening a Skill whose content has not been generated yet needs the AI to be reachable. If it isn't, that Skill shows a retryable "not generated yet" state; nothing else is affected.
- **Regeneration** replaces an uncompleted Skill's Quest with a new version. Earlier Attempts stay tied to the Quest version they were made against, and XP comes only from the single Completion per Skill, so Regeneration can never award XP twice or alter recorded progress.
