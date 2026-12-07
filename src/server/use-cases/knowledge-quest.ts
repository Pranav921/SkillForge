import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { knowledgeQuestSchema, type Question } from "@/domain/content/schemas";
import {
  buildFeedback,
  grade,
  presentQuiz,
  type Feedback,
  type QuizPresentation,
} from "@/domain/quiz";
import {
  isConquered,
  levelForXp,
  skillStates,
  totalXp,
  type ProgressionInput,
  type SkillState,
} from "@/domain/progression";
import type { FailureType } from "../ai/pipeline";
import type { Tx } from "../db/client";
import {
  DELETED,
  generateSkillContent,
  type ContentGenerationOptions,
} from "./content-generation";
import {
  adventure,
  attempt,
  completion,
  lesson,
  questVersion,
  skill,
} from "../db/schema";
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

export interface OwnedSkill {
  row: typeof skill.$inferSelect;
  data: AdventureProgressData;
  state: SkillState;
}

/**
 * The Skill, only if it is in an Adventure of the resolved Learner (ADR-0002).
 * When the caller names an Adventure (the URL does), the Skill must belong to it.
 */
export async function loadOwnedSkill(
  ctx: UseCaseContext,
  skillId: string,
  adventureId?: string,
): Promise<OwnedSkill | null> {
  return ctx.tx(async (tx) => {
    const [found] = await tx
      .select({ skill })
      .from(skill)
      .innerJoin(adventure, eq(skill.adventureId, adventure.id))
      .where(
        and(
          eq(skill.id, skillId),
          eq(adventure.learnerId, ctx.learner.id),
          adventureId === undefined ? undefined : eq(skill.adventureId, adventureId),
        ),
      );
    if (!found) return null;
    const data = (await loadProgressData(tx, [found.skill.adventureId])).get(
      found.skill.adventureId,
    )!;
    const state = skillStates(toProgressionInput(data))[skillId];
    return { row: found.skill, data, state };
  });
}

async function loadCurrentQuest(db: Tx, skillId: string) {
  const [row] = await db
    .select()
    .from(questVersion)
    .where(and(eq(questVersion.skillId, skillId), eq(questVersion.isCurrent, true)));
  return row ?? null;
}

type QuestRow = typeof questVersion.$inferSelect;

function questionsOf(row: QuestRow): Question[] {
  const parsed = knowledgeQuestSchema.safeParse(row.content);
  if (!parsed.success) {
    throw new Error(`Quest version ${row.id} holds invalid Knowledge Quest content.`);
  }
  return parsed.data.questions;
}

const skillInput = z.strictObject({
  skillId: idSchema,
  /** The Adventure named in the URL; when given, the Skill must belong to it. */
  adventureId: idSchema.optional(),
});

// ---------------------------------------------------------------- openSkill

export interface SkillLesson {
  body: string;
  learningObjectives: string[];
  searchPhrases: string[];
  links: { title: string; url: string }[];
}

/** Quest summary only: never answer keys or Rationales. */
export type QuestSummary =
  | {
      type: "knowledge";
      questVersionId: string;
      version: number;
      questionCount: number;
    }
  | { type: "practical"; questVersionId: string; version: number; task: string };

export type OpenedSkill =
  | {
      state: "locked";
      skillId: string;
      /** Only the Prerequisites that still need to be Completed. */
      prerequisites: { id: string; name: string }[];
    }
  | {
      /** Available, but its Lesson and Quest could not be generated; retryable. */
      state: "not_generated";
      skillId: string;
      name: string;
      failureType: FailureType;
      message: string;
    }
  | {
      state: "available" | "completed";
      skillId: string;
      name: string;
      lesson: SkillLesson;
      quest: QuestSummary;
      /** Set once the Skill is Completed. */
      completion: {
        kind: "verified" | "self_reported";
        reflection: string | null;
      } | null;
    };

/**
 * Opens a Skill. A Locked Skill never triggers generation. An Available (or
 * Completed) Skill whose content is not generated yet has it generated now
 * when `options.runtime` is given; content that exists is only read, so no AI
 * call is made for it, whatever the provider is.
 */
export async function openSkill(
  ctx: UseCaseContext,
  input: unknown,
  options: ContentGenerationOptions = {},
): Promise<Result<OpenedSkill>> {
  const parsed = parseInput(skillInput, input);
  if (!parsed.ok) return parsed;
  const owned = await loadOwnedSkill(
    ctx,
    parsed.value.skillId,
    parsed.value.adventureId,
  );
  if (!owned) return fail("not_found", "Skill not found.");
  const { row, data, state } = owned;

  if (state === "locked") {
    const prereqs = data.skills.find((s) => s.id === row.id)!.prerequisites;
    const missing = prereqs.filter((p) => !data.completions.has(p));
    const names = missing.length
      ? await ctx.tx((tx) =>
          tx
            .select({ id: skill.id, name: skill.name })
            .from(skill)
            .where(inArray(skill.id, missing))
            .orderBy(skill.position),
        )
      : [];
    return ok({ state, skillId: row.id, prerequisites: names });
  }

  const loadContent = () =>
    ctx.tx(async (tx) => {
      const [lessonRow] = await tx
        .select()
        .from(lesson)
        .where(eq(lesson.skillId, row.id));
      return { lessonRow, quest: await loadCurrentQuest(tx, row.id) };
    });
  let { lessonRow, quest } = await loadContent();
  if ((!lessonRow || !quest) && row.contentState === "not_generated") {
    const failed = await generateSkillContent(ctx, row, options);
    if (failed === DELETED) return fail("not_found", "Skill not found.");
    if (failed) {
      return ok({ state: "not_generated", skillId: row.id, name: row.name, ...failed });
    }
    ({ lessonRow, quest } = await loadContent());
  }
  if (!lessonRow || !quest) {
    throw new Error(`Skill ${row.id} has no generated content.`);
  }
  const content = quest.content as { type?: string; task?: string };
  const summary: QuestSummary =
    content.type === "practical"
      ? {
          type: "practical",
          questVersionId: quest.id,
          version: quest.version,
          task: String(content.task ?? ""),
        }
      : {
          type: "knowledge",
          questVersionId: quest.id,
          version: quest.version,
          questionCount: questionsOf(quest).length,
        };
  const [completionRow] =
    state === "completed"
      ? await ctx.tx((tx) =>
          tx
            .select({ kind: completion.kind, reflection: completion.reflection })
            .from(completion)
            .where(eq(completion.skillId, row.id)),
        )
      : [];
  return ok({
    state,
    skillId: row.id,
    name: row.name,
    completion: completionRow ?? null,
    lesson: {
      body: lessonRow.body,
      learningObjectives: row.objectives,
      searchPhrases: lessonRow.searchPhrases,
      links: lessonRow.links ?? [],
    },
    quest: summary,
  });
}

// ------------------------------------------------------------ startAttempt

export interface StartedAttempt {
  skillId: string;
  questVersionId: string;
  version: number;
  presentation: QuizPresentation;
}

/** Rejects Locked and Completed Skills; presents the current version without answer data. */
async function loadAttemptTarget(
  ctx: UseCaseContext,
  skillId: string,
  adventureId?: string,
): Promise<
  Result<{ owned: OwnedSkill; quest: QuestRow; questions: Question[] }>
> {
  const owned = await loadOwnedSkill(ctx, skillId, adventureId);
  if (!owned) return fail("not_found", "Skill not found.");
  if (owned.state === "locked") {
    return fail("skill_locked", "This Skill is Locked.");
  }
  if (owned.state === "completed") {
    return fail("skill_completed", "This Skill is already Completed.");
  }
  if (owned.row.questType !== "knowledge") {
    return fail("invalid_input", "This Skill does not have a Knowledge Quest.");
  }
  const quest = await ctx.tx((tx) => loadCurrentQuest(tx, skillId));
  if (!quest) return fail("not_found", "Quest not found.");
  return ok({ owned, quest, questions: questionsOf(quest) });
}

export async function startAttempt(
  ctx: UseCaseContext,
  input: unknown,
): Promise<Result<StartedAttempt>> {
  const parsed = parseInput(skillInput, input);
  if (!parsed.ok) return parsed;
  const target = await loadAttemptTarget(
    ctx,
    parsed.value.skillId,
    parsed.value.adventureId,
  );
  if (!target.ok) return target;
  const { quest, questions } = target.value;
  return ok({
    skillId: parsed.value.skillId,
    questVersionId: quest.id,
    version: quest.version,
    presentation: presentQuiz(questions, ctx.random ?? Math.random),
  });
}

// ----------------------------------------------------------- submitAttempt

const submitInput = z.strictObject({
  skillId: idSchema,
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

export interface SubmittedAttempt {
  attemptId: string;
  passed: boolean;
  feedback: Feedback;
  /** Set only on the first passing Attempt. */
  progression: Progression | null;
}

export interface Progression {
  xpGained: number;
  totalXp: number;
  level: number;
  leveledUp: boolean;
  newlyAvailableSkills: { id: string; name: string }[];
  conquered: boolean;
}

/**
 * Progression before and after Completing this Skill, from the progression
 * rules (nothing stored). Shared by passing Attempts and Practical Quests.
 */
export async function computeProgression(
  ctx: UseCaseContext,
  owned: OwnedSkill,
): Promise<Progression> {
  return ctx.tx((tx) => computeProgressionIn(tx, ctx.learner.id, owned));
}

/** `computeProgression` inside a caller's Learner-bound transaction. */
export async function computeProgressionIn(
  tx: Tx,
  learnerId: string,
  owned: OwnedSkill,
): Promise<Progression> {
  const skillId = owned.row.id;
  const adventureRows = await tx
    .select({ id: adventure.id })
    .from(adventure)
    .where(eq(adventure.learnerId, learnerId));
  const allData = await loadProgressData(
    tx,
    adventureRows.map((r) => r.id),
  );
  const before: ProgressionInput[] = [];
  const after: ProgressionInput[] = [];
  for (const [id, d] of allData) {
    const input = toProgressionInput(d);
    before.push(input);
    after.push(
      id === owned.row.adventureId
        ? { ...input, completedSkillIds: [...input.completedSkillIds, skillId] }
        : input,
    );
  }
  const thisBefore = toProgressionInput(owned.data);
  const thisAfter = after[[...allData.keys()].indexOf(owned.row.adventureId)];
  const statesBefore = skillStates(thisBefore);
  const statesAfter = skillStates(thisAfter);
  const xpBefore = totalXp(before);
  const xpAfter = totalXp(after);

  const newlyIds = owned.data.skills
    .filter(
      (s) => statesBefore[s.id] === "locked" && statesAfter[s.id] === "available",
    )
    .map((s) => s.id);
  const newly = newlyIds.length
    ? await tx
        .select({ id: skill.id, name: skill.name })
        .from(skill)
        .where(inArray(skill.id, newlyIds))
        .orderBy(skill.position)
    : [];
  return {
    xpGained: xpAfter - xpBefore,
    totalXp: xpAfter,
    level: levelForXp(xpAfter),
    leveledUp: levelForXp(xpAfter) > levelForXp(xpBefore),
    newlyAvailableSkills: newly,
    conquered: isConquered(thisAfter),
  };
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && new Set(a).size === a.length && b.every((x) => a.includes(x));
}

/** The shown order must be a permutation of this version's questions and options. */
export function shownOrderMatches(
  questions: readonly Question[],
  shown: { questionId: string; optionIds: string[] }[],
): boolean {
  if (
    !sameSet(
      shown.map((s) => s.questionId),
      questions.map((q) => q.id),
    )
  ) {
    return false;
  }
  return shown.every((s) =>
    sameSet(
      s.optionIds,
      questions.find((q) => q.id === s.questionId)!.options.map((o) => o.id),
    ),
  );
}

export async function submitAttempt(
  ctx: UseCaseContext,
  input: unknown,
): Promise<Result<SubmittedAttempt>> {
  const parsed = parseInput(submitInput, input);
  if (!parsed.ok) return parsed;
  const { skillId, questVersionId, shownOrder, answers } = parsed.value;

  const owned = await loadOwnedSkill(ctx, skillId);
  if (!owned) return fail("not_found", "Skill not found.");
  if (owned.state === "locked") return fail("skill_locked", "This Skill is Locked.");
  if (owned.state === "completed") {
    return fail("skill_completed", "This Skill is already Completed.");
  }
  if (owned.row.questType !== "knowledge") {
    return fail("invalid_input", "This Skill does not have a Knowledge Quest.");
  }

  const [submitted] = await ctx.tx((tx) =>
    tx
      .select()
      .from(questVersion)
      .where(
        and(eq(questVersion.id, questVersionId), eq(questVersion.skillId, skillId)),
      ),
  );
  if (!submitted) return fail("invalid_input", "Unknown Quest version for this Skill.");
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
  const writeAttempt = (tx: Tx) =>
    tx.insert(attempt).values({
      id: attemptId,
      skillId,
      questVersionId: submitted.id,
      shownOrder,
      chosenOptions: answers,
      score: graded.correctCount,
      passed: graded.passed,
      createdAt: now,
    });
  const touchAdventure = (tx: Tx) =>
    tx
      .update(adventure)
      .set({ lastPlayedAt: now })
      .where(eq(adventure.id, owned.row.adventureId));

  if (!graded.passed) {
    await ctx.tx(async (tx) => {
      await writeAttempt(tx);
      await touchAdventure(tx);
    });
    return ok({ attemptId, passed: false, feedback, progression: null });
  }

  const progression = await computeProgression(ctx, owned);

  // One transaction: the Attempt, the Completion and the last-played time all
  // land or none do. The share lock on the Skill row keeps a Regeneration from
  // replacing the Quest version being submitted; the unique constraint on
  // completion.skill_id decides a race between two passing submissions.
  try {
    const stale = await ctx.tx(async (tx) => {
      await tx.select({ id: skill.id }).from(skill).where(eq(skill.id, skillId)).for("share");
      const [current] = await tx
        .select({ id: questVersion.id })
        .from(questVersion)
        .where(and(eq(questVersion.skillId, skillId), eq(questVersion.isCurrent, true)));
      if (current?.id !== submitted.id) return true;
      await writeAttempt(tx);
      await touchAdventure(tx);
      await tx.insert(completion).values({
        id: randomUUID(),
        skillId,
        kind: "verified",
        reflection: null,
        completedAt: now,
      });
      return false;
    });
    if (stale) {
      return fail("quest_superseded", "This Quest version is no longer current.");
    }
  } catch (error) {
    // Postgres aborted that transaction: look again in a new one.
    const [existing] = await ctx.tx((tx) =>
      tx.select({ id: completion.id }).from(completion).where(eq(completion.skillId, skillId)),
    );
    if (existing) {
      return fail("skill_completed", "This Skill is already Completed.");
    }
    throw error;
  }

  return ok({ attemptId, passed: true, feedback, progression });
}

// ---------------------------------------------------------- attempt history

export interface AttemptHistoryEntry {
  id: string;
  /** ISO 8601. */
  date: string;
  score: { correct: number; total: number };
  passed: boolean;
  questVersion: number;
  /** True when the Attempt was made on a Quest version that is no longer current. */
  earlierVersion: boolean;
}

export async function getAttemptHistory(
  ctx: UseCaseContext,
  input: unknown,
): Promise<Result<AttemptHistoryEntry[]>> {
  const parsed = parseInput(skillInput, input);
  if (!parsed.ok) return parsed;
  const owned = await loadOwnedSkill(
    ctx,
    parsed.value.skillId,
    parsed.value.adventureId,
  );
  if (!owned) return fail("not_found", "Skill not found.");

  const rows = await ctx.tx((tx) =>
    tx
      .select({ attempt, quest: questVersion })
      .from(attempt)
      .innerJoin(questVersion, eq(attempt.questVersionId, questVersion.id))
      .where(eq(attempt.skillId, owned.row.id))
      .orderBy(desc(attempt.createdAt), desc(attempt.id)),
  );

  return ok(
    rows.map(({ attempt: a, quest }) => ({
      id: a.id,
      date: a.createdAt.toISOString(),
      score: { correct: a.score, total: questionsOf(quest).length },
      passed: a.passed,
      questVersion: quest.version,
      earlierVersion: !quest.isCurrent,
    })),
  );
}

// -------------------------------------------------- completed Skill results

export interface CompletedResults {
  score: { correct: number; total: number };
  /** Date of the passing Attempt, ISO 8601. */
  date: string;
  /** Questions in the order the Learner saw them, with the key and Rationales. */
  questions: {
    id: string;
    text: string;
    options: {
      id: string;
      text: string;
      correct: boolean;
      chosen: boolean;
      rationale: string;
    }[];
  }[];
}

const storedShownOrder = z.array(
  z.object({ questionId: z.string(), optionIds: z.array(z.string()) }),
);
const storedAnswers = z.array(
  z.object({ questionId: z.string(), optionId: z.string() }),
);

/**
 * The passing Attempt of a Completed Skill, with the full review. Answer data is
 * returned only once the Skill is Completed; otherwise this is `null`.
 */
export async function getCompletedResults(
  ctx: UseCaseContext,
  input: unknown,
): Promise<Result<CompletedResults | null>> {
  const parsed = parseInput(skillInput, input);
  if (!parsed.ok) return parsed;
  const owned = await loadOwnedSkill(
    ctx,
    parsed.value.skillId,
    parsed.value.adventureId,
  );
  if (!owned) return fail("not_found", "Skill not found.");
  if (owned.state !== "completed") return ok(null);

  const [row] = await ctx.tx((tx) =>
    tx
      .select({ attempt, quest: questVersion })
      .from(attempt)
      .innerJoin(questVersion, eq(attempt.questVersionId, questVersion.id))
      .where(and(eq(attempt.skillId, owned.row.id), eq(attempt.passed, true)))
      .orderBy(attempt.createdAt, attempt.id)
      .limit(1),
  );
  if (!row) return ok(null);

  return ok(reviewOf(row.attempt, questionsOf(row.quest)));
}

/** A stored passing Attempt as its review. Call only once that Quest is passed. */
export function reviewOf(
  passing: { score: number; createdAt: Date; shownOrder: unknown; chosenOptions: unknown },
  questions: readonly Question[],
): CompletedResults {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const shownOrder = storedShownOrder.parse(passing.shownOrder);
  const chosen = new Map(
    storedAnswers.parse(passing.chosenOptions).map((a) => [a.questionId, a.optionId]),
  );

  return {
    score: { correct: passing.score, total: questions.length },
    date: passing.createdAt.toISOString(),
    questions: shownOrder.flatMap((s) => {
      const q = byId.get(s.questionId);
      if (!q) return [];
      return [
        {
          id: q.id,
          text: q.text,
          options: s.optionIds.flatMap((id) => {
            const o = q.options.find((x) => x.id === id);
            return o
              ? [
                  {
                    id: o.id,
                    text: o.text,
                    correct: o.correct,
                    chosen: chosen.get(q.id) === o.id,
                    rationale: o.rationale,
                  },
                ]
              : [];
          }),
        },
      ];
    }),
  };
}
