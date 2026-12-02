import { randomUUID } from "node:crypto";
import type { BatchItem } from "drizzle-orm/batch";
import { z } from "zod";
import {
  adventureNameForGoal,
  BACKGROUND_MAX_LENGTH,
  GOAL_MAX_LENGTH,
  STARTING_DIFFICULTIES,
} from "@/domain/goal";
import type { GoalRefusal, SkillTreeOutline } from "@/domain/content/schemas";
import type { AiLogger } from "../ai/config";
import { FAILURE_MESSAGES, generateContent, type FailureType } from "../ai/pipeline";
import type { AiRuntime } from "../ai/runtime";
import { adventure, bossQuest, prerequisite, skill } from "../db/schema";
import { ok, parseInput, type Result, type UseCaseContext } from "./result";

/** The server's own limits. The form's limits are for convenience only. */
const generateAdventureInput = z.strictObject({
  goal: z.string().trim().min(1).max(GOAL_MAX_LENGTH),
  startingDifficulty: z.enum(STARTING_DIFFICULTIES),
  background: z.string().trim().max(BACKGROUND_MAX_LENGTH).optional(),
});

export type GenerateAdventureOutcome =
  | { status: "created"; adventureId: string }
  | { status: "refusal"; reason: GoalRefusal["reason"]; message: string }
  | { status: "failure"; failureType: FailureType; message: string };

export interface GenerateAdventureOptions {
  /** Built from server configuration, never from the request. */
  runtime: AiRuntime;
  /** The request's abort signal; it reaches every provider call. */
  abortSignal?: AbortSignal;
  logger?: AiLogger;
}

/**
 * Saves a validated outline as a new Adventure owned by the resolved Learner.
 * Skills have no content yet ("not generated"); the Boss Quest keeps its outline.
 * Written in one atomic batch.
 */
async function saveOutline(
  ctx: UseCaseContext,
  input: {
    goal: string;
    startingDifficulty: (typeof STARTING_DIFFICULTIES)[number];
    background?: string;
  },
  outline: SkillTreeOutline,
): Promise<string> {
  const now = (ctx.now ?? (() => new Date()))();
  const adventureId = randomUUID();
  const skillIds = new Map(outline.skills.map((s) => [s.id, randomUUID()]));
  const boss = outline.bossQuests[0];

  const statements: BatchItem<"sqlite">[] = [
    ctx.db.insert(adventure).values({
      id: adventureId,
      learnerId: ctx.learner.id,
      // The name fits the editing limit; the Goal is kept whole.
      name: adventureNameForGoal(input.goal),
      goal: input.goal,
      startingDifficulty: input.startingDifficulty,
      background: input.background ? input.background : null,
      source: "generated",
      createdAt: now,
      lastPlayedAt: now,
    }),
    ctx.db.insert(skill).values(
      outline.skills.map((s, position) => ({
        id: skillIds.get(s.id)!,
        adventureId,
        position,
        name: s.name,
        description: s.description,
        objectives: [...s.learningObjectives],
        tier: s.tier,
        questType: s.questType as "knowledge" | "practical",
        contentState: "not_generated" as const,
      })),
    ),
  ];

  const prereqs = outline.skills.flatMap((s) =>
    s.prerequisites.map((p) => ({
      skillId: skillIds.get(s.id)!,
      prerequisiteSkillId: skillIds.get(p)!,
    })),
  );
  if (prereqs.length > 0) statements.push(ctx.db.insert(prerequisite).values(prereqs));

  // The capstone task and the questions are generated later, with the Boss Quest.
  statements.push(
    ctx.db.insert(bossQuest).values({
      adventureId,
      name: boss.name,
      description: boss.description,
      capstoneTask: "",
    }),
  );

  await ctx.db.batch(statements as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  return adventureId;
}

/**
 * Generates an Adventure from a Goal. Input is validated here, on the server.
 * Nothing is saved unless the AI returned an outline that passed validation and
 * the request was not cancelled. A refusal or failure is an outcome, not an error.
 */
export async function generateAdventure(
  ctx: UseCaseContext,
  input: unknown,
  options: GenerateAdventureOptions,
): Promise<Result<GenerateAdventureOutcome>> {
  const parsed = parseInput(generateAdventureInput, input);
  if (!parsed.ok) return parsed;
  const { goal, startingDifficulty, background } = parsed.value;

  const outcome = await generateContent(
    options.runtime,
    { kind: "outline", goal, startingDifficulty, ...(background ? { background } : {}) },
    { abortSignal: options.abortSignal, logger: options.logger },
  );

  if (outcome.status === "refusal") {
    return ok({
      status: "refusal",
      reason: outcome.refusal.reason,
      message: outcome.refusal.message,
    });
  }
  if (outcome.status === "failure") {
    return ok({
      status: "failure",
      failureType: outcome.failure.type,
      message: outcome.failure.message,
    });
  }
  // The Learner may have cancelled while the answer was arriving.
  if (options.abortSignal?.aborted) {
    return ok({
      status: "failure",
      failureType: "cancelled",
      message: FAILURE_MESSAGES.cancelled,
    });
  }

  const adventureId = await saveOutline(ctx, parsed.value, outcome.value);
  return ok({ status: "created", adventureId });
}
