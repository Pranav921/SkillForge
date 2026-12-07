import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { adventure, completion, questVersion } from "../db/schema";
import {
  computeProgression,
  loadOwnedSkill,
  type Progression,
} from "./knowledge-quest";
import { fail, idSchema, ok, parseInput, type Result, type UseCaseContext } from "./result";

export const MAX_REFLECTION_LENGTH = 1000;

const completeInput = z.strictObject({
  skillId: idSchema,
  /** The Adventure named in the URL; when given, the Skill must belong to it. */
  adventureId: idSchema.optional(),
  /** The Learner must have confirmed that the Completion is Self-reported and permanent. */
  confirmed: z.literal(true, { error: "Confirm the Self-reported Completion." }),
  reflection: z.string().max(MAX_REFLECTION_LENGTH).optional(),
});

export interface CompletedPracticalQuest {
  progression: Progression;
}

/** Records a Self-reported Completion; the Skill's full XP is awarded. */
export async function completePracticalQuest(
  ctx: UseCaseContext,
  input: unknown,
): Promise<Result<CompletedPracticalQuest>> {
  const parsed = parseInput(completeInput, input);
  if (!parsed.ok) return parsed;
  const { skillId, adventureId, reflection } = parsed.value;

  const owned = await loadOwnedSkill(ctx, skillId, adventureId);
  if (!owned) return fail("not_found", "Skill not found.");
  if (owned.state === "locked") return fail("skill_locked", "This Skill is Locked.");
  if (owned.state === "completed") {
    return fail("skill_completed", "This Skill is already Completed.");
  }
  if (owned.row.questType !== "practical") {
    return fail("invalid_input", "This Skill does not have a Practical Quest.");
  }
  // There is nothing to complete until the Quest's content exists.
  const [quest] = await ctx.tx((tx) =>
    tx
      .select({ id: questVersion.id })
      .from(questVersion)
      .where(and(eq(questVersion.skillId, skillId), eq(questVersion.isCurrent, true))),
  );
  if (!quest) return fail("not_found", "Quest not found.");

  const progression = await computeProgression(ctx, owned);
  const now = (ctx.now ?? (() => new Date()))();
  const text = reflection?.trim() ? reflection : null;

  // The unique constraint on completion.skill_id decides a race: the Completion
  // and the last-played time are one transaction and land or do not.
  try {
    await ctx.tx(async (tx) => {
      await tx.insert(completion).values({
        id: randomUUID(),
        skillId,
        kind: "self_reported",
        reflection: text,
        completedAt: now,
      });
      await tx
        .update(adventure)
        .set({ lastPlayedAt: now })
        .where(eq(adventure.id, owned.row.adventureId));
    });
  } catch (error) {
    // Postgres aborted that transaction: look again in a new one.
    const [existing] = await ctx.tx((tx) =>
      tx.select({ id: completion.id }).from(completion).where(eq(completion.skillId, skillId)),
    );
    if (existing) return fail("skill_completed", "This Skill is already Completed.");
    throw error;
  }
  return ok({ progression });
}
