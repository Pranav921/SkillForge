"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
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

// Server actions only call the use-case layer. The Learner is resolved on the
// server by getUseCaseContext; nothing here accepts a Learner from the client.

export async function startAdventureAction(formData: FormData): Promise<void> {
  const result = await startAdventure(await getUseCaseContext(), {
    starterTreeId: String(formData.get("starterTreeId") ?? ""),
  });
  if (!result.ok) throw new Error(result.error.message);
  redirect(`/adventures/${result.value.adventureId}`);
}

/** A fresh Attempt: a newly shuffled presentation without answer data. */
export async function startAttemptAction(skillId: string) {
  return startAttempt(await getUseCaseContext(), { skillId });
}

export async function completePracticalQuestAction(input: unknown) {
  const result = await completePracticalQuest(await getUseCaseContext(), input);
  // A Completion changes the Learner's XP and the Skill's state, so the
  // server-rendered parts of the page are refreshed.
  if (result.ok) refresh();
  return result;
}

export async function renameAdventureAction(input: unknown) {
  const result = await renameAdventure(await getUseCaseContext(), input);
  if (result.ok) refresh();
  return result;
}

export async function editSkillAction(input: unknown) {
  const result = await editSkill(await getUseCaseContext(), input);
  if (result.ok) refresh();
  return result;
}

/** What deleting an Adventure would cost; changes nothing. */
export async function previewAdventureDeletionAction(adventureId: string) {
  return previewAdventureDeletion(await getUseCaseContext(), { adventureId });
}

export async function deleteAdventureAction(input: unknown) {
  const result = await deleteAdventure(await getUseCaseContext(), input);
  // Deleting lowers the Learner's XP, so the header and Dashboard are refreshed.
  if (result.ok) refresh();
  return result;
}

/** A fresh Boss Quest knowledge-part Attempt, without answer data. */
export async function startBossAttemptAction(adventureId: string) {
  return startBossAttempt(await getUseCaseContext(), { adventureId });
}

export async function submitBossAttemptAction(input: unknown) {
  const result = await submitBossAttempt(await getUseCaseContext(), input);
  if (result.ok) refresh();
  return result;
}

export async function completeCapstoneAction(input: unknown) {
  const result = await completeCapstone(await getUseCaseContext(), input);
  if (result.ok) refresh();
  return result;
}

export async function submitAttemptAction(input: unknown) {
  const result = await submitAttempt(await getUseCaseContext(), input);
  // Every Attempt adds to the Attempt history, and a pass also changes the
  // Learner's XP, so the server-rendered parts of the page are refreshed.
  if (result.ok) refresh();
  return result;
}
