import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { FAILURE_MESSAGES, generateContent, type FailureType } from "../ai/pipeline";
import { completion, lesson, questVersion } from "../db/schema";
import {
  loadAdventureBrief,
  notGenerated,
  skillExists,
  type ContentGenerationOptions,
  type NotGenerated,
} from "./content-generation";
import { loadOwnedSkill } from "./knowledge-quest";
import { fail, idSchema, ok, parseInput, type Result, type UseCaseContext } from "./result";

// Regeneration (spec, Regeneration; ADR-0003). Only the Quest is replaced: the
// Lesson stays, and the old Quest version is kept and marked superseded, so
// earlier Attempts keep pointing at it. Completions belong to the Skill, not to
// a Quest version, and a Completed Skill cannot be regenerated (checked before
// the AI call and again when saving), so nothing here can award XP or change
// progression.

const regenerateInput = z.strictObject({
  skillId: idSchema,
  /** The Adventure named in the URL; when given, the Skill must belong to it. */
  adventureId: idSchema.optional(),
});

export type RegenerationOutcome =
  | { status: "regenerated"; questVersionId: string; version: number }
  /** The current Quest version is untouched. */
  | { status: "failed"; failureType: FailureType; message: string };

const failed = (f: NotGenerated): Result<RegenerationOutcome> =>
  ok({ status: "failed", failureType: f.failureType, message: f.message });

export async function regenerateQuest(
  ctx: UseCaseContext,
  input: unknown,
  options: ContentGenerationOptions = {},
): Promise<Result<RegenerationOutcome>> {
  const parsed = parseInput(regenerateInput, input);
  if (!parsed.ok) return parsed;
  const owned = await loadOwnedSkill(ctx, parsed.value.skillId, parsed.value.adventureId);
  if (!owned) return fail("not_found", "Skill not found.");
  const { row } = owned;
  if (owned.state === "locked") return fail("skill_locked", "This Skill is Locked.");
  if (owned.state === "completed") {
    return fail("skill_completed", "A Completed Skill's Quest cannot be regenerated.");
  }
  if (!options.runtime?.model) {
    return fail("ai_unavailable", FAILURE_MESSAGES.ai_unavailable);
  }

  const [lessonRow] = await ctx.db.select().from(lesson).where(eq(lesson.skillId, row.id));
  const [previous] = await ctx.db
    .select()
    .from(questVersion)
    .where(and(eq(questVersion.skillId, row.id), eq(questVersion.isCurrent, true)));
  if (!lessonRow || !previous) return fail("not_found", "Quest not found.");

  const brief = await loadAdventureBrief(ctx, row.adventureId);
  const outcome = await generateContent(
    options.runtime,
    {
      kind: "skillContent",
      ...brief,
      lesson: lessonRow.body,
      skill: {
        name: row.name,
        description: row.description,
        learningObjectives: [...row.objectives],
        tier: row.tier,
        questType: row.questType,
      },
    },
    { abortSignal: options.abortSignal, logger: options.logger },
  );
  // The Skill may have been deleted, with its Adventure, during the AI call.
  if (!(await skillExists(ctx, row.id))) return fail("not_found", "Skill not found.");
  if (outcome.status === "refusal") return failed(notGenerated("provider_refusal"));
  if (outcome.status === "failure") return failed(notGenerated(outcome.failure.type));
  // Only the Quest is used; the Lesson in the answer is dropped. The Skill's
  // Quest type was fixed by the outline and the AI cannot change it.
  const quest = outcome.value.quest;
  if (quest.type !== row.questType) return failed(notGenerated("invalid_output"));
  if (options.abortSignal?.aborted) return failed(notGenerated("cancelled"));

  const now = (ctx.now ?? (() => new Date()))();
  const created = { id: randomUUID(), version: previous.version + 1 };
  // The Skill may have been Completed during the AI call. SQLite evaluates this
  // inside the batch, so a Completed Skill keeps its Quest.
  const notCompleted = sql`NOT EXISTS (SELECT 1 FROM ${completion} WHERE ${completion.skillId} = ${row.id})`;
  let inserted: { id: string }[];
  try {
    // One atomic batch: the old version stops being current and the new one is
    // saved, or neither. The unique (Skill, version) constraint settles two
    // simultaneous Regenerations: the loser is rolled back.
    [, inserted] = await ctx.db.batch([
      ctx.db
        .update(questVersion)
        .set({ isCurrent: false })
        .where(
          and(eq(questVersion.id, previous.id), eq(questVersion.isCurrent, true), notCompleted),
        ),
      // The selected values follow the table's column order.
      ctx.db
        .insert(questVersion)
        .select(
          sql`SELECT ${created.id}, ${row.id}, ${created.version}, ${sql.param(quest, questVersion.content)}, ${sql.param(true, questVersion.isCurrent)}, ${sql.param(now, questVersion.createdAt)} WHERE ${notCompleted}`,
        )
        .returning({ id: questVersion.id }),
    ]);
  } catch (error) {
    // Deleted just before the save: the new version fails its foreign-key check.
    if (!(await skillExists(ctx, row.id))) return fail("not_found", "Skill not found.");
    const [current] = await ctx.db
      .select({ id: questVersion.id })
      .from(questVersion)
      .where(and(eq(questVersion.skillId, row.id), eq(questVersion.isCurrent, true)));
    if (current && current.id !== previous.id) {
      return fail("invalid_input", "The Quest was just regenerated. Reload the page.");
    }
    throw error;
  }
  if (inserted.length === 0) {
    return fail("skill_completed", "A Completed Skill's Quest cannot be regenerated.");
  }
  return ok({ status: "regenerated", questVersionId: created.id, version: created.version });
}
