import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { MAX_DESCRIPTION_LENGTH, MAX_NAME_LENGTH, nameProblem } from "@/domain/limits";
import { levelForXp, totalXp } from "@/domain/progression";
import type { Tx } from "../db/client";
import { adventure, skill } from "../db/schema";
import { loadProgressData, toProgressionInput } from "./progress-data";
import {
  fail,
  idSchema,
  ok,
  parseInput,
  type Result,
  type UseCaseContext,
} from "./result";

// Editing is names and descriptions only. Tier, Prerequisites, Lesson and Quest
// are never touched here, and Completions are permanent.

const nameSchema = z.string().trim().min(1).max(MAX_NAME_LENGTH);

// The name's limits are checked by `nameProblem`, whose message the page shows.
const renameInput = z.strictObject({ adventureId: idSchema, name: z.string().trim() });

const sameName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Renames one of the Learner's Adventures. Another Learner's is not found. A name
 * another of the Learner's Adventures has is rejected, ignoring case.
 */
export async function renameAdventure(
  ctx: UseCaseContext,
  input: unknown,
): Promise<Result<{ name: string }>> {
  const parsed = parseInput(renameInput, input);
  if (!parsed.ok) return parsed;
  const { adventureId, name } = parsed.value;
  const problem = nameProblem(name);
  if (problem) return fail("invalid_input", problem);

  return ctx.tx(async (tx) => {
    const owned = await tx
      .select({ id: adventure.id, name: adventure.name })
      .from(adventure)
      .where(eq(adventure.learnerId, ctx.learner.id));
    const target = owned.find((a) => a.id === adventureId);
    if (!target) return fail("not_found", "Adventure not found.");
    // Its own name, in any capitalisation, is always allowed.
    if (
      !sameName(target.name, name) &&
      owned.some((a) => a.id !== adventureId && sameName(a.name, name))
    ) {
      return fail("invalid_input", "Another Adventure already has this name.");
    }

    const updated = await tx
      .update(adventure)
      .set({ name })
      .where(
        and(eq(adventure.id, adventureId), eq(adventure.learnerId, ctx.learner.id)),
      )
      .returning({ id: adventure.id });
    if (updated.length === 0) return fail("not_found", "Adventure not found.");
    return ok({ name });
  });
}

const editSkillInput = z.strictObject({
  skillId: idSchema,
  /** The Adventure named in the URL; when given, the Skill must belong to it. */
  adventureId: idSchema.optional(),
  name: nameSchema,
  description: z.string().trim().max(MAX_DESCRIPTION_LENGTH),
});

/** Edits a Skill's name and description. Another Learner's Skill is not found. */
export async function editSkill(
  ctx: UseCaseContext,
  input: unknown,
): Promise<Result<{ name: string; description: string }>> {
  const parsed = parseInput(editSkillInput, input);
  if (!parsed.ok) return parsed;
  const { skillId, adventureId, name, description } = parsed.value;

  return ctx.tx(async (tx) => {
    const [owned] = await tx
      .select({ id: skill.id })
      .from(skill)
      .innerJoin(adventure, eq(skill.adventureId, adventure.id))
      .where(
        and(
          eq(skill.id, skillId),
          eq(adventure.learnerId, ctx.learner.id),
          adventureId === undefined ? undefined : eq(skill.adventureId, adventureId),
        ),
      );
    if (!owned) return fail("not_found", "Skill not found.");

    await tx.update(skill).set({ name, description }).where(eq(skill.id, skillId));
    return ok({ name, description });
  });
}

export interface DeletionPreview {
  adventureName: string;
  /** The XP the Learner would lose: what this Adventure has earned. */
  xpLost: number;
  totalXpBefore: number;
  totalXpAfter: number;
  levelBefore: number;
  levelAfter: number;
}

/** The Learner's other Adventures are untouched; only this one's XP is removed. */
async function previewFor(
  tx: Tx,
  learnerId: string,
  adventureId: string,
): Promise<DeletionPreview | null> {
  const rows = await tx
    .select({ id: adventure.id, name: adventure.name })
    .from(adventure)
    .where(eq(adventure.learnerId, learnerId));
  const target = rows.find((r) => r.id === adventureId);
  if (!target) return null;

  const data = await loadProgressData(
    tx,
    rows.map((r) => r.id),
  );
  const before = totalXp(rows.map((r) => toProgressionInput(data.get(r.id)!)));
  const xpLost = totalXp([toProgressionInput(data.get(target.id)!)]);
  const after = before - xpLost;
  return {
    adventureName: target.name,
    xpLost,
    totalXpBefore: before,
    totalXpAfter: after,
    levelBefore: levelForXp(before),
    levelAfter: levelForXp(after),
  };
}

const previewInput = z.strictObject({ adventureId: idSchema });

/** What deleting an Adventure would cost the Learner. Changes nothing. */
export async function previewAdventureDeletion(
  ctx: UseCaseContext,
  input: unknown,
): Promise<Result<DeletionPreview>> {
  const parsed = parseInput(previewInput, input);
  if (!parsed.ok) return parsed;
  const preview = await ctx.tx((tx) =>
    previewFor(tx, ctx.learner.id, parsed.value.adventureId),
  );
  if (!preview) return fail("not_found", "Adventure not found.");
  return ok(preview);
}

const deleteInput = z.strictObject({
  adventureId: idSchema,
  /** The Learner must have confirmed, having seen the preview. */
  confirmed: z.literal(true, { error: "Confirm the deletion." }),
});

/**
 * Deletes an Adventure and everything it owns (Skills, Lessons, Quests,
 * Attempts, Completions, Boss Quest) through the foreign-key cascades. One
 * statement, so it lands completely or not at all.
 */
export async function deleteAdventure(
  ctx: UseCaseContext,
  input: unknown,
): Promise<Result<DeletionPreview>> {
  const parsed = parseInput(deleteInput, input);
  if (!parsed.ok) return parsed;
  const { adventureId } = parsed.value;

  return ctx.tx(async (tx) => {
    const preview = await previewFor(tx, ctx.learner.id, adventureId);
    if (!preview) return fail("not_found", "Adventure not found.");

    await tx
      .delete(adventure)
      .where(
        and(eq(adventure.id, adventureId), eq(adventure.learnerId, ctx.learner.id)),
      );
    return ok(preview);
  });
}
