import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { AiLogger } from "../ai/config";
import { CONTENT_FAILURE_MESSAGES, generateContent, type FailureType } from "../ai/pipeline";
import type { AiRuntime } from "../ai/runtime";
import {
  adventure,
  bossQuest,
  bossQuestVersion,
  lesson,
  questVersion,
  skill,
} from "../db/schema";
import type { UseCaseContext } from "./result";

// Second stage of ADR-0003: a Skill's Lesson and Quest, and the Boss Quest's
// content, are generated the first time they are opened. The pipeline validates
// the content; it is saved in one atomic batch, so nothing partial is ever
// kept. Simultaneous first opens, in any server instance, share one generation
// through a database lease keyed by the content. Unique constraints still
// settle any other race: the loser's batch is rolled back and it reads the
// winner's content instead.

export interface ContentGenerationOptions {
  /** Built from server configuration. Without one, AI counts as unavailable. */
  runtime?: AiRuntime;
  abortSignal?: AbortSignal;
  logger?: AiLogger;
  /** How long a caller waits for another instance writing the same content. Tests shorten it. */
  wait?: { maxMs: number; pollMs: number };
}

/** Why content could not be generated; the Skill stays "not generated yet". */
export interface NotGenerated {
  failureType: FailureType;
  /** A fixed, safe message. */
  message: string;
}

/** A failure of this type, with the Learner's message for it. */
export function notGenerated(failureType: FailureType): NotGenerated {
  return { failureType, message: CONTENT_FAILURE_MESSAGES[failureType] };
}

/**
 * The Skill, or the Boss Quest's Adventure, was deleted while its content was
 * being generated. Callers report it as not found.
 */
export const DELETED = "deleted";

type GenerationResult = NotGenerated | typeof DELETED | null;

/** How long a caller waits for another instance's generation of the same content. */
const DEFAULT_WAIT = { maxMs: 25_000, pollMs: 750 } as const;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Distributed single-flight. The caller that takes the database lease on
 * `key` (`skill:<id>`, `boss:<id>`) generates; any other caller, in this process
 * or another instance, polls the database for a bounded time and then serves
 * the saved content (null), reports "still being written" (time ran out) or that
 * it couldn't be written (the holder finished without saving). A caller that had
 * to wait never generates: the Learner tries again with a later open. The lease
 * expires on its own if its holder's function was cut off. Unique constraints
 * stay the final backstop.
 */
async function singleFlight(
  ctx: UseCaseContext,
  key: string,
  runtime: AiRuntime,
  options: ContentGenerationOptions,
  hasContent: () => Promise<boolean>,
  generate: (bound: AiRuntime) => Promise<GenerationResult>,
): Promise<GenerationResult> {
  const bound = runtime.forLearner(ctx.learner.id);
  const wait = options.wait ?? DEFAULT_WAIT;
  const deadline = Date.now() + wait.maxMs;
  let waited = false;
  for (;;) {
    let lease;
    try {
      lease = await bound.acquireContentLease(key);
    } catch {
      return notGenerated("ai_unavailable");
    }
    if (lease) {
      try {
        if (!waited) return await generate(bound);
        // The holder is gone. It saved the content, or it failed: either way
        // this request makes no provider call.
        return (await hasContent()) ? null : notGenerated("not_written");
      } finally {
        await lease.release();
      }
    }
    waited = true;
    if (options.abortSignal?.aborted) return notGenerated("cancelled");
    if (await hasContent()) return null;
    if (Date.now() >= deadline) return notGenerated("still_writing");
    await sleep(wait.pollMs);
  }
}

export async function loadAdventureBrief(ctx: UseCaseContext, adventureId: string) {
  const [row] = await ctx.tx((tx) =>
    tx
      .select({
        goal: adventure.goal,
        background: adventure.background,
        startingDifficulty: adventure.startingDifficulty,
      })
      .from(adventure)
      .where(eq(adventure.id, adventureId)),
  );
  return {
    goal: row?.goal ?? "",
    ...(row?.background ? { background: row.background } : {}),
    ...(row ? { startingDifficulty: row.startingDifficulty } : {}),
  };
}

/** True when this Skill already has its Lesson and a current Quest version. */
export async function skillHasContent(ctx: UseCaseContext, skillId: string): Promise<boolean> {
  return ctx.tx(async (tx) => {
    const [lessonRow] = await tx
      .select({ skillId: lesson.skillId })
      .from(lesson)
      .where(eq(lesson.skillId, skillId));
    const [quest] = await tx
      .select({ id: questVersion.id })
      .from(questVersion)
      .where(and(eq(questVersion.skillId, skillId), eq(questVersion.isCurrent, true)));
    return Boolean(lessonRow && quest);
  });
}

export async function skillExists(ctx: UseCaseContext, skillId: string): Promise<boolean> {
  const [row] = await ctx.tx((tx) =>
    tx.select({ id: skill.id }).from(skill).where(eq(skill.id, skillId)),
  );
  return Boolean(row);
}

/**
 * Generates, validates and saves a Skill's Lesson and Quest (first Quest
 * version), then marks the Skill "generated". Returns null once the content
 * exists, DELETED if the Skill was deleted meanwhile, or why it could not be
 * made. The caller has already checked that the Skill belongs to the Learner
 * and is not Locked.
 */
export async function generateSkillContent(
  ctx: UseCaseContext,
  skillRow: typeof skill.$inferSelect,
  options: ContentGenerationOptions,
): Promise<GenerationResult> {
  const { runtime } = options;
  if (!runtime) return notGenerated("ai_unavailable");
  if (!runtime.model) return notGenerated(unavailableType(runtime));
  return singleFlight(
    ctx,
    `skill:${skillRow.id}`,
    runtime,
    options,
    () => skillHasContent(ctx, skillRow.id),
    (bound) => runSkillGeneration(ctx, skillRow, bound, options),
  );
}

/** Paused (SKILLFORGE_AI_DISABLED) or merely unavailable. */
function unavailableType(runtime: AiRuntime): FailureType {
  return runtime.config.settings.disabled ? "ai_paused" : "ai_unavailable";
}

async function runSkillGeneration(
  ctx: UseCaseContext,
  skillRow: typeof skill.$inferSelect,
  runtime: AiRuntime,
  options: ContentGenerationOptions,
): Promise<GenerationResult> {
  // An earlier run may have saved it after the caller looked.
  if (await skillHasContent(ctx, skillRow.id)) return null;
  const brief = await loadAdventureBrief(ctx, skillRow.adventureId);
  const outcome = await generateContent(
    runtime,
    {
      kind: "skillContent",
      ...brief,
      skill: {
        name: skillRow.name,
        description: skillRow.description,
        learningObjectives: [...skillRow.objectives],
        tier: skillRow.tier,
        questType: skillRow.questType,
      },
    },
    { abortSignal: options.abortSignal, logger: options.logger },
  );

  if (outcome.status === "refusal") return notGenerated("provider_refusal");
  if (outcome.status === "failure") return notGenerated(outcome.failure.type);
  const content = outcome.value;
  // The Skill's Quest type was fixed by the outline; the AI cannot change it.
  if (content.quest.type !== skillRow.questType) return notGenerated("invalid_output");
  if (options.abortSignal?.aborted) return notGenerated("cancelled");

  const now = (ctx.now ?? (() => new Date()))();
  try {
    // One transaction (no provider call inside it): all three rows land or none.
    await ctx.tx(async (tx) => {
      await tx.insert(lesson).values({
        skillId: skillRow.id,
        body: content.lesson.body,
        searchPhrases: [...content.lesson.searchPhrases],
        links: null,
      });
      await tx.insert(questVersion).values({
        id: randomUUID(),
        skillId: skillRow.id,
        version: 1,
        content: structuredClone(content.quest),
        isCurrent: true,
        createdAt: now,
      });
      await tx
        .update(skill)
        .set({ contentState: "generated" })
        .where(eq(skill.id, skillRow.id));
    });
  } catch (error) {
    // A simultaneous first open saved it first; its content is the one served.
    // (That transaction was aborted; these reads run in new ones.)
    if (await skillHasContent(ctx, skillRow.id)) return null;
    if (!(await skillExists(ctx, skillRow.id))) return DELETED;
    throw error;
  }
  return null;
}

async function bossHasContent(ctx: UseCaseContext, adventureId: string): Promise<boolean> {
  const [row] = await ctx.tx((tx) =>
    tx
      .select({ id: bossQuestVersion.id })
      .from(bossQuestVersion)
      .where(
        and(
          eq(bossQuestVersion.adventureId, adventureId),
          eq(bossQuestVersion.isCurrent, true),
        ),
      ),
  );
  return Boolean(row);
}

async function bossExists(ctx: UseCaseContext, adventureId: string): Promise<boolean> {
  const [row] = await ctx.tx((tx) =>
    tx
      .select({ adventureId: bossQuest.adventureId })
      .from(bossQuest)
      .where(eq(bossQuest.adventureId, adventureId)),
  );
  return Boolean(row);
}

/**
 * Generates, validates and saves the Boss Quest's content (a knowledge part and
 * a capstone task) as its first version. Same rules as Skill content. The
 * caller has already checked ownership and that the Boss Quest is unlocked.
 */
export async function generateBossContent(
  ctx: UseCaseContext,
  adventureId: string,
  options: ContentGenerationOptions,
): Promise<GenerationResult> {
  const { runtime } = options;
  if (!runtime) return notGenerated("ai_unavailable");
  if (!runtime.model) return notGenerated(unavailableType(runtime));
  return singleFlight(
    ctx,
    `boss:${adventureId}`,
    runtime,
    options,
    () => bossHasContent(ctx, adventureId),
    (bound) => runBossGeneration(ctx, adventureId, bound, options),
  );
}

async function runBossGeneration(
  ctx: UseCaseContext,
  adventureId: string,
  runtime: AiRuntime,
  options: ContentGenerationOptions,
): Promise<GenerationResult> {
  // An earlier run may have saved it after the caller looked.
  if (await bossHasContent(ctx, adventureId)) return null;
  const [outline] = await ctx.tx((tx) =>
    tx
      .select({ name: bossQuest.name, description: bossQuest.description })
      .from(bossQuest)
      .where(eq(bossQuest.adventureId, adventureId)),
  );
  if (!outline) return DELETED;
  const brief = await loadAdventureBrief(ctx, adventureId);
  const skills = await ctx.tx((tx) =>
    tx
      .select({ name: skill.name, objectives: skill.objectives })
      .from(skill)
      .where(eq(skill.adventureId, adventureId))
      .orderBy(skill.position),
  );
  const outcome = await generateContent(
    runtime,
    {
      kind: "bossQuest",
      ...brief,
      bossQuest: outline,
      skills: skills.map((s) => ({ name: s.name, learningObjectives: [...s.objectives] })),
    },
    { abortSignal: options.abortSignal, logger: options.logger },
  );

  if (outcome.status === "refusal") return notGenerated("provider_refusal");
  if (outcome.status === "failure") return notGenerated(outcome.failure.type);
  const content = outcome.value;
  if (options.abortSignal?.aborted) return notGenerated("cancelled");

  const now = (ctx.now ?? (() => new Date()))();
  try {
    await ctx.tx(async (tx) => {
      await tx
        .update(bossQuest)
        .set({ capstoneTask: content.capstoneTask })
        .where(eq(bossQuest.adventureId, adventureId));
      await tx.insert(bossQuestVersion).values({
        id: randomUUID(),
        adventureId,
        version: 1,
        content: structuredClone({ questions: content.questions }),
        isCurrent: true,
        createdAt: now,
      });
    });
  } catch (error) {
    if (await bossHasContent(ctx, adventureId)) return null;
    if (!(await bossExists(ctx, adventureId))) return DELETED;
    throw error;
  }
  return null;
}
