"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { UnauthenticatedError } from "@/server/auth/unauthenticated";
import { getUseCaseContext } from "@/server/context";
import { startAdventure } from "@/server/use-cases/starter-trees";
import { startAttempt, submitAttempt } from "@/server/use-cases/knowledge-quest";
import {
  completeCapstone,
  startBossAttempt,
  submitBossAttempt,
} from "@/server/use-cases/boss-quest";
import { completePracticalQuest } from "@/server/use-cases/practical-quest";
import {
  deleteAdventure,
  editSkill,
  previewAdventureDeletion,
  renameAdventure,
} from "@/server/use-cases/editing";
import { fail, type Result, type UseCaseContext } from "@/server/use-cases/result";

// Server actions only call the use-case layer. The Learner is resolved on the
// server by getUseCaseContext; nothing here accepts a Learner from the client.

/** Runs a use case as the signed-in Learner; signed out, nothing runs. */
async function asLearner<T>(run: (ctx: UseCaseContext) => Promise<Result<T>>): Promise<Result<T>> {
  let ctx: UseCaseContext;
  try {
    ctx = await getUseCaseContext();
  } catch (error) {
    if (error instanceof UnauthenticatedError) return fail(error.code, error.message);
    throw error;
  }
  return run(ctx);
}

/** A form action with no result: signed out, it throws `UnauthenticatedError`. */
export async function startAdventureAction(formData: FormData): Promise<void> {
  const result = await startAdventure(await getUseCaseContext(), {
    starterTreeId: String(formData.get("starterTreeId") ?? ""),
  });
  if (!result.ok) throw new Error(result.error.message);
  // The sidebar lists the Adventures, so the new one must reach it.
  refresh();
  redirect(`/adventures/${result.value.adventureId}`);
}

/** A fresh Attempt: a newly shuffled presentation without answer data. */
export async function startAttemptAction(skillId: string) {
  return asLearner((ctx) => startAttempt(ctx, { skillId }));
}

export async function completePracticalQuestAction(input: unknown) {
  const result = await asLearner((ctx) => completePracticalQuest(ctx, input));
  // A Completion changes the Learner's XP and the Skill's state, so the
  // server-rendered parts of the page are refreshed.
  if (result.ok) refresh();
  return result;
}

export async function renameAdventureAction(input: unknown) {
  const result = await asLearner((ctx) => renameAdventure(ctx, input));
  if (result.ok) refresh();
  return result;
}

export async function editSkillAction(input: unknown) {
  const result = await asLearner((ctx) => editSkill(ctx, input));
  if (result.ok) refresh();
  return result;
}

/** What deleting an Adventure would cost; changes nothing. */
export async function previewAdventureDeletionAction(adventureId: string) {
  return asLearner((ctx) => previewAdventureDeletion(ctx, { adventureId }));
}

export async function deleteAdventureAction(input: unknown) {
  const result = await asLearner((ctx) => deleteAdventure(ctx, input));
  // Deleting lowers the Learner's XP, so the header and Dashboard are refreshed.
  if (result.ok) refresh();
  return result;
}

/** A fresh Boss Quest knowledge-part Attempt, without answer data. */
export async function startBossAttemptAction(adventureId: string) {
  return asLearner((ctx) => startBossAttempt(ctx, { adventureId }));
}

export async function submitBossAttemptAction(input: unknown) {
  const result = await asLearner((ctx) => submitBossAttempt(ctx, input));
  if (result.ok) refresh();
  return result;
}

export async function completeCapstoneAction(input: unknown) {
  const result = await asLearner((ctx) => completeCapstone(ctx, input));
  if (result.ok) refresh();
  return result;
}

export async function submitAttemptAction(input: unknown) {
  const result = await asLearner((ctx) => submitAttempt(ctx, input));
  // Every Attempt adds to the Attempt history, and a pass also changes the
  // Learner's XP, so the server-rendered parts of the page are refreshed.
  if (result.ok) refresh();
  return result;
}
