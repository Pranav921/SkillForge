import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { questionSchema, type Question } from "@/domain/content/schemas";
import {
  buildFeedback,
  grade,
  presentQuiz,
  type QuizPresentation,
} from "@/domain/quiz";
import {
  CONQUERED_XP,
  bossQuestState,
  isConquered,
  levelForXp,
  totalXp,
} from "@/domain/progression";
import type { FailureType } from "../ai/pipeline";
import type { Tx } from "../db/client";
import {
  adventure,
  bossAttempt,
  bossPartCompletion,
  bossQuest,
  bossQuestVersion,
  skill,
} from "../db/schema";
import {
  DELETED,
  generateBossContent,
  type ContentGenerationOptions,
} from "./content-generation";
import { MAX_REFLECTION_LENGTH } from "./practical-quest";
import {
  reviewOf,
  shownOrderMatches,
  type AttemptHistoryEntry,
  type CompletedResults,
  type Progression,
  type SubmittedAttempt,
} from "./knowledge-quest";
import {
  loadProgressData,
  toProgressionInput,
  type AdventureProgressData,
} from "./progress-data";
import {
  fail,
  idSchema,
  ok,
  parseInput,
  type Result,
  type UseCaseContext,
} from "./result";

// The Boss Quest of one Adventure: a 10-question knowledge part (the Knowledge
// Quest rules) and a self-reported capstone part (the Practical Quest rules).
// Neither part earns XP alone; when both are done the Adventure is Conquered
// and its bonus is counted by the progression rules. The server alone decides
// unlocking and Conquered; unique (adventure, part) rows settle every race.

type Part = "knowledge" | "capstone";
type VersionRow = typeof bossQuestVersion.$inferSelect;

const bossContentSchema = z.object({ questions: z.array(questionSchema) });

function questionsOf(row: VersionRow): Question[] {
  const parsed = bossContentSchema.safeParse(row.content);
  if (!parsed.success) {
    throw new Error(`Boss Quest version ${row.id} holds invalid content.`);
  }
  return parsed.data.questions;
}

interface OwnedBoss {
  adventureId: string;
  boss: typeof bossQuest.$inferSelect;
  data: AdventureProgressData;
  locked: boolean;
}

/** The Boss Quest, only if its Adventure belongs to the resolved Learner (ADR-0002). */
async function loadOwnedBoss(
  ctx: UseCaseContext,
  adventureId: string,
): Promise<OwnedBoss | null> {
  return ctx.tx(async (tx) => {
    const [found] = await tx
      .select({ boss: bossQuest })
      .from(bossQuest)
      .innerJoin(adventure, eq(bossQuest.adventureId, adventure.id))
      .where(
        and(eq(adventure.id, adventureId), eq(adventure.learnerId, ctx.learner.id)),
      );
    if (!found) return null;
    const data = (await loadProgressData(tx, [adventureId])).get(adventureId)!;
    return {
      adventureId,
      boss: found.boss,
      data,
      locked: bossQuestState(toProgressionInput(data)) === "locked",
    };
  });
}

async function loadCurrentVersion(db: Tx, adventureId: string) {
  const [row] = await db
    .select()
    .from(bossQuestVersion)
    .where(
      and(
        eq(bossQuestVersion.adventureId, adventureId),
        eq(bossQuestVersion.isCurrent, true),
      ),
    );
  return row ?? null;
}

/** Rejects a Locked Boss Quest or a part that is already done. */
function checkPlayable(owned: OwnedBoss, part: Part): Result<null> {
  if (owned.locked) {
    return fail("boss_quest_locked", "The Boss Quest is Locked.");
  }
  if (owned.data.bossParts.has(part)) {
    return fail("boss_part_completed", "This Boss Quest part is already done.");
  }
  return ok(null);
}

const adventureInput = z.strictObject({ adventureId: idSchema });

// ---------------------------------------------------------- openBossQuest

export type OpenedBossQuest =
  | {
      state: "locked";
      name: string;
      description: string;
      /** The Skills that still need to be Completed. */
      remainingSkills: { id: string; name: string }[];
    }
  | {
      /** Unlocked, but its content could not be generated; retryable. */
      state: "not_generated";
      name: string;
      description: string;
      failureType: FailureType;
      message: string;
    }
  | {
      state: "available" | "conquered";
      name: string;
      description: string;
      capstoneTask: string;
      /** Never includes answer keys or Rationales. */
      knowledge: { done: boolean; version: number; questionCount: number };
      capstone: { done: boolean; reflection: string | null };
    };

/**
 * Opens the Boss Quest. A Locked Boss Quest never triggers generation. The
 * first time it is opened after unlocking, its content is generated (when
 * `options.runtime` is given) under the same rules as Skill content.
 */
export async function openBossQuest(
  ctx: UseCaseContext,
  input: unknown,
  options: ContentGenerationOptions = {},
): Promise<Result<OpenedBossQuest>> {
  const parsed = parseInput(adventureInput, input);
  if (!parsed.ok) return parsed;
  const owned = await loadOwnedBoss(ctx, parsed.value.adventureId);
  if (!owned) return fail("not_found", "Boss Quest not found.");
  const { data } = owned;
  let boss = owned.boss;

  if (owned.locked) {
    const remaining = data.skills
      .filter((s) => !data.completions.has(s.id))
      .map((s) => s.id);
    const names = remaining.length
      ? await ctx.tx((tx) =>
          tx
            .select({ id: skill.id, name: skill.name })
            .from(skill)
            .where(inArray(skill.id, remaining))
            .orderBy(skill.position),
        )
      : [];
    return ok({
      state: "locked",
      name: boss.name,
      description: boss.description,
      remainingSkills: names,
    });
  }

  let version = await ctx.tx((tx) => loadCurrentVersion(tx, owned.adventureId));
  if (!version) {
    const failed = await generateBossContent(ctx, owned.adventureId, options);
    if (failed === DELETED) return fail("not_found", "Boss Quest not found.");
    if (failed) {
      return ok({
        state: "not_generated",
        name: boss.name,
        description: boss.description,
        ...failed,
      });
    }
    version = await ctx.tx((tx) => loadCurrentVersion(tx, owned.adventureId));
  }
  if (!version) throw new Error(`Boss Quest ${owned.adventureId} has no content.`);
  // The capstone task is saved together with the content, which may have
  // happened after the Boss Quest was read.
  if (boss.capstoneTask === "") {
    boss = (await loadOwnedBoss(ctx, owned.adventureId))?.boss ?? boss;
  }
  const [capstoneRow] = data.bossParts.has("capstone")
    ? await ctx.tx((tx) =>
        tx
          .select({ reflection: bossPartCompletion.reflection })
          .from(bossPartCompletion)
          .where(
            and(
              eq(bossPartCompletion.adventureId, owned.adventureId),
              eq(bossPartCompletion.part, "capstone"),
            ),
          ),
      )
    : [];
  const conquered = isConquered(toProgressionInput(data));
  return ok({
    state: conquered ? "conquered" : "available",
    name: boss.name,
    description: boss.description,
    capstoneTask: boss.capstoneTask,
    knowledge: {
      done: data.bossParts.has("knowledge"),
      version: version.version,
      questionCount: questionsOf(version).length,
    },
    capstone: {
      done: data.bossParts.has("capstone"),
      reflection: capstoneRow?.reflection ?? null,
    },
  });
}

// ------------------------------------------------------ startBossAttempt

export interface StartedBossAttempt {
  adventureId: string;
  questVersionId: string;
  version: number;
  presentation: QuizPresentation;
}

export async function startBossAttempt(
  ctx: UseCaseContext,
  input: unknown,
): Promise<Result<StartedBossAttempt>> {
  const parsed = parseInput(adventureInput, input);
  if (!parsed.ok) return parsed;
  const owned = await loadOwnedBoss(ctx, parsed.value.adventureId);
  if (!owned) return fail("not_found", "Boss Quest not found.");
  const playable = checkPlayable(owned, "knowledge");
  if (!playable.ok) return playable;
  const version = await ctx.tx((tx) => loadCurrentVersion(tx, owned.adventureId));
  if (!version) return fail("not_found", "Boss Quest content not found.");
  return ok({
    adventureId: owned.adventureId,
    questVersionId: version.id,
    version: version.version,
    presentation: presentQuiz(questionsOf(version), ctx.random ?? Math.random),
  });
}

// ----------------------------------------------------- submitBossAttempt

const submitInput = z.strictObject({
  adventureId: idSchema,
  questVersionId: idSchema,
  shownOrder: z
    .array(
      z.strictObject({
        questionId: idSchema,
        optionIds: z.array(idSchema).max(50),
      }),
    )
    .max(100),
  answers: z
    .array(z.strictObject({ questionId: idSchema, optionId: idSchema }))
    .max(100),
});

/**
 * What the Learner's XP looks like once this request's part is recorded.
 * Only the request that records the second part reports Conquered (and the
 * bonus): the part inserted last decides, so two simultaneous final
 * submissions report it exactly once. The bonus itself is never stored; it is
 * counted by the progression rules once both part rows exist.
 */
async function progressionAfterPart(
  tx: Tx,
  learnerId: string,
  adventureId: string,
  part: Part,
): Promise<Progression> {
  const adventureRows = await tx
    .select({ id: adventure.id })
    .from(adventure)
    .where(eq(adventure.learnerId, learnerId));
  const allData = await loadProgressData(
    tx,
    adventureRows.map((r) => r.id),
  );
  // The identity column orders the parts in the order they were recorded.
  const [last] = await tx
    .select({ part: bossPartCompletion.part })
    .from(bossPartCompletion)
    .where(eq(bossPartCompletion.adventureId, adventureId))
    .orderBy(desc(bossPartCompletion.seq))
    .limit(1);
  const thisData = allData.get(adventureId)!;
  const conquered =
    isConquered(toProgressionInput(thisData)) && last?.part === part;
  const xpAfter = totalXp([...allData.values()].map(toProgressionInput));
  const xpBefore = conquered ? xpAfter - CONQUERED_XP : xpAfter;
  return {
    xpGained: xpAfter - xpBefore,
    totalXp: xpAfter,
    level: levelForXp(xpAfter),
    leveledUp: levelForXp(xpAfter) > levelForXp(xpBefore),
    newlyAvailableSkills: [],
    conquered,
  };
}

/**
 * Everything `write` does lands or none of it does, in one transaction. The
 * Boss Quest row is locked first, so two parts are recorded one after the other
 * and the identity order matches the commit order; the unique part row then
 * decides a race. After a violation (which aborts the transaction) the part is
 * looked up again in a new one.
 */
async function writeInTransaction<T>(
  ctx: UseCaseContext,
  adventureId: string,
  part: Part,
  write: (tx: Tx) => Promise<T>,
): Promise<Result<T>> {
  try {
    return ok(
      await ctx.tx(async (tx) => {
        await tx
          .select({ id: bossQuest.adventureId })
          .from(bossQuest)
          .where(eq(bossQuest.adventureId, adventureId))
          .for("update");
        return write(tx);
      }),
    );
  } catch (error) {
    const [existing] = await ctx.tx((tx) =>
      tx
        .select({ id: bossPartCompletion.id })
        .from(bossPartCompletion)
        .where(
          and(
            eq(bossPartCompletion.adventureId, adventureId),
            eq(bossPartCompletion.part, part),
          ),
        ),
    );
    if (existing) {
      return fail("boss_part_completed", "This Boss Quest part is already done.");
    }
    throw error;
  }
}

/**
 * Grades an Attempt at the knowledge part. Same shape as a Knowledge Quest
 * Attempt; `progression` is set only on the passing Attempt.
 */
export async function submitBossAttempt(
  ctx: UseCaseContext,
  input: unknown,
): Promise<Result<SubmittedAttempt>> {
  const parsed = parseInput(submitInput, input);
  if (!parsed.ok) return parsed;
  const { adventureId, questVersionId, shownOrder, answers } = parsed.value;

  const owned = await loadOwnedBoss(ctx, adventureId);
  if (!owned) return fail("not_found", "Boss Quest not found.");
  const playable = checkPlayable(owned, "knowledge");
  if (!playable.ok) return playable;

  const [submitted] = await ctx.tx((tx) =>
    tx
      .select()
      .from(bossQuestVersion)
      .where(
        and(
          eq(bossQuestVersion.id, questVersionId),
          eq(bossQuestVersion.adventureId, adventureId),
        ),
      ),
  );
  if (!submitted) return fail("invalid_input", "Unknown Boss Quest version.");
  if (!submitted.isCurrent) {
    return fail("quest_superseded", "This Quest version is no longer current.");
  }
  const questions = questionsOf(submitted);
  if (!shownOrderMatches(questions, shownOrder)) {
    return fail("invalid_input", "The shown order does not belong to this Quest version.");
  }
  const graded = grade(questions, answers);
  if (!graded.ok) return fail("invalid_input", graded.error);
  const feedback = buildFeedback(questions, answers);

  const now = (ctx.now ?? (() => new Date()))();
  const attemptId = randomUUID();
  const written = await writeInTransaction(ctx, adventureId, "knowledge", async (tx) => {
    await tx.insert(bossAttempt).values({
      id: attemptId,
      adventureId,
      bossQuestVersionId: submitted.id,
      shownOrder,
      chosenOptions: answers,
      score: graded.correctCount,
      passed: graded.passed,
      createdAt: now,
    });
    await tx
      .update(adventure)
      .set({ lastPlayedAt: now })
      .where(eq(adventure.id, adventureId));
    if (!graded.passed) return null;
    await tx.insert(bossPartCompletion).values({
      id: randomUUID(),
      adventureId,
      part: "knowledge",
      reflection: null,
      completedAt: now,
    });
    // Inside the same transaction and lock, so the part recorded last decides.
    return progressionAfterPart(tx, ctx.learner.id, adventureId, "knowledge");
  });
  if (!written.ok) return written;
  return ok({
    attemptId,
    passed: graded.passed,
    feedback,
    progression: written.value,
  });
}

// ------------------------------------------------------- completeCapstone

const capstoneInput = z.strictObject({
  adventureId: idSchema,
  /** The Learner must have confirmed that the Completion is Self-reported and permanent. */
  confirmed: z.literal(true, { error: "Confirm the Self-reported Completion." }),
  reflection: z.string().max(MAX_REFLECTION_LENGTH).optional(),
});

export interface CompletedCapstone {
  progression: Progression;
}

/** Records the capstone part once, as a Self-reported Completion. */
export async function completeCapstone(
  ctx: UseCaseContext,
  input: unknown,
): Promise<Result<CompletedCapstone>> {
  const parsed = parseInput(capstoneInput, input);
  if (!parsed.ok) return parsed;
  const { adventureId, reflection } = parsed.value;

  const owned = await loadOwnedBoss(ctx, adventureId);
  if (!owned) return fail("not_found", "Boss Quest not found.");
  const playable = checkPlayable(owned, "capstone");
  if (!playable.ok) return playable;
  // There is nothing to complete until the Boss Quest's content exists.
  const version = await ctx.tx((tx) => loadCurrentVersion(tx, owned.adventureId));
  if (!version || owned.boss.capstoneTask.trim() === "") {
    return fail("not_found", "Boss Quest content not found.");
  }

  const now = (ctx.now ?? (() => new Date()))();
  const written = await writeInTransaction(ctx, adventureId, "capstone", async (tx) => {
    await tx.insert(bossPartCompletion).values({
      id: randomUUID(),
      adventureId,
      part: "capstone",
      reflection: reflection?.trim() ? reflection : null,
      completedAt: now,
    });
    await tx
      .update(adventure)
      .set({ lastPlayedAt: now })
      .where(eq(adventure.id, adventureId));
    return progressionAfterPart(tx, ctx.learner.id, adventureId, "capstone");
  });
  if (!written.ok) return written;
  return ok({ progression: written.value });
}

// ------------------------------------------------ getBossCompletedResults

/**
 * The passing Attempt of the knowledge part, with the full review. Answer data is
 * returned only once that part is passed; otherwise this is `null`.
 */
export async function getBossCompletedResults(
  ctx: UseCaseContext,
  input: unknown,
): Promise<Result<CompletedResults | null>> {
  const parsed = parseInput(adventureInput, input);
  if (!parsed.ok) return parsed;
  const owned = await loadOwnedBoss(ctx, parsed.value.adventureId);
  if (!owned) return fail("not_found", "Boss Quest not found.");
  if (!owned.data.bossParts.has("knowledge")) return ok(null);

  const [row] = await ctx.tx((tx) =>
    tx
      .select({ attempt: bossAttempt, version: bossQuestVersion })
      .from(bossAttempt)
      .innerJoin(
        bossQuestVersion,
        eq(bossAttempt.bossQuestVersionId, bossQuestVersion.id),
      )
      .where(
        and(eq(bossAttempt.adventureId, owned.adventureId), eq(bossAttempt.passed, true)),
      )
      .orderBy(bossAttempt.createdAt, bossAttempt.id)
      .limit(1),
  );
  return ok(row ? reviewOf(row.attempt, questionsOf(row.version)) : null);
}

// ------------------------------------------------ getBossAttemptHistory

export async function getBossAttemptHistory(
  ctx: UseCaseContext,
  input: unknown,
): Promise<Result<AttemptHistoryEntry[]>> {
  const parsed = parseInput(adventureInput, input);
  if (!parsed.ok) return parsed;
  const owned = await loadOwnedBoss(ctx, parsed.value.adventureId);
  if (!owned) return fail("not_found", "Boss Quest not found.");

  const rows = await ctx.tx((tx) =>
    tx
      .select({ attempt: bossAttempt, version: bossQuestVersion })
      .from(bossAttempt)
      .innerJoin(
        bossQuestVersion,
        eq(bossAttempt.bossQuestVersionId, bossQuestVersion.id),
      )
      .where(eq(bossAttempt.adventureId, owned.adventureId))
      .orderBy(desc(bossAttempt.createdAt), desc(bossAttempt.id)),
  );

  return ok(
    rows.map(({ attempt: a, version }) => ({
      id: a.id,
      date: a.createdAt.toISOString(),
      score: { correct: a.score, total: questionsOf(version).length },
      passed: a.passed,
      questVersion: version.version,
      earlierVersion: !version.isCurrent,
    })),
  );
}
