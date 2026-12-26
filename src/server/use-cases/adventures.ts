import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { nextStep } from "@/domain/next-step";
import {
  adventureXp,
  bossQuestState,
  completedSkillCount,
  completionPercentage,
isConquered,
  levelForXp,
  skillStates,
  skillXp,
  totalXp,
  type BossQuestState,
  type ProgressionInput,
  type SkillState,
} from "@/domain/progression";
import { adventure, attempt, bossQuest, lesson, skill } from "../db/schema";
import type { StartingDifficulty } from "../starter-trees";
import {
  loadProgressData,
  toProgressionInput,
  type CompletionKind,
} from "./progress-data";
import {
  fail,
  idSchema,
  ok,
  parseInput,
  type Result,
  type UseCaseContext,
} from "./result";

export interface DashboardAdventure {
  id: string;
  name: string;
  goal: string;
  completionPercentage: number;
  completedSkills: number;
  skillCount: number;
  conquered: boolean;
  /** What the Learner can do next, from the progression rules. */
  next: DashboardNextStep;
  /** ISO 8601. */
  startedAt: string;
  /** ISO 8601. */
  lastPlayedAt: string;
}

export type DashboardNextStep =
  | { kind: "skill"; skillName: string }
  | { kind: "boss" }
  | { kind: "conquered" }
  | { kind: "none" };

export interface Dashboard {
  adventures: DashboardAdventure[];
  totalXp: number;
  level: number;
}

const noInput = z.strictObject({}).optional();

/** The Learner's Adventures plus total XP and Level, all from the progression rules. */
export async function getDashboard(
  ctx: UseCaseContext,
  input?: unknown,
): Promise<Result<Dashboard>> {
  const parsed = parseInput(noInput, input);
  if (!parsed.ok) return parsed;

  const { rows, data, skillNames } = await ctx.tx(async (tx) => {
    const rows = await tx
      .select()
      .from(adventure)
      .where(eq(adventure.learnerId, ctx.learner.id))
      .orderBy(desc(adventure.lastPlayedAt), desc(adventure.createdAt));
    const ids = rows.map((r) => r.id);
    const data = await loadProgressData(tx, ids);
    const skillNames = ids.length
      ? await tx
          .select({ id: skill.id, name: skill.name })
          .from(skill)
          .where(inArray(skill.adventureId, ids))
      : [];
    return { rows, data, skillNames };
  });
  const names = new Map(skillNames.map((s) => [s.id, s.name]));
  const inputs = rows.map((r) => toProgressionInput(data.get(r.id)!));
  const xp = totalXp(inputs);

  return ok({
    adventures: rows.map((r, i) => ({
      id: r.id,
      name: r.name,
      goal: r.goal,
      completionPercentage: completionPercentage(inputs[i]),
      completedSkills: completedSkillCount(inputs[i]),
      skillCount: inputs[i].skills.length,
      conquered: isConquered(inputs[i]),
      next: dashboardNextStep(inputs[i], names),
      startedAt: r.createdAt.toISOString(),
      lastPlayedAt: r.lastPlayedAt.toISOString(),
    })),
    totalXp: xp,
    level: levelForXp(xp),
  });
}

/** The same next step the Adventure's own page offers, with the Skill named. */
function dashboardNextStep(
  progression: ProgressionInput,
  names: Map<string, string>,
): DashboardNextStep {
  const states = skillStates(progression);
  const step = nextStep({
    skills: progression.skills.map((s) => ({ ...s, state: states[s.id] })),
    bossState: bossQuestState(progression),
    conquered: isConquered(progression),
  });
  if (step.kind !== "skill") return step;
  return { kind: "skill", skillName: names.get(step.skillId)! };
}

export interface SkillView {
  id: string;
  name: string;
  description: string;
  tier: number;
  xp: number;
  questType: "knowledge" | "practical";
  state: SkillState;
  /** Ids of the Skills that must be Completed first. */
  prerequisites: string[];
  /** Set only when the Skill is Completed. */
  completionKind: CompletionKind | null;
  /** True once the Learner has opened the Skill: an Attempt, or a written Lesson. */
  opened: boolean;
}

export interface AdventureView {
  adventure: {
    id: string;
    name: string;
    goal: string;
    startingDifficulty: StartingDifficulty;
    source: string;
    completionPercentage: number;
    conquered: boolean;
    xp: number;
    /** ISO 8601. */
    lastPlayedAt: string;
  };
  /** In Skill Tree order; enough for both the graph and the List view. */
  skills: SkillView[];
  bossQuest: {
    name: string;
    description: string;
    state: BossQuestState;
    knowledgeDone: boolean;
    capstoneDone: boolean;
  };
}

const getAdventureInput = z.strictObject({ adventureId: idSchema });

/**
 * One Adventure's Skill Tree with every Skill's state. An Adventure the
 * resolved Learner doesn't own is reported as not found (ADR-0002).
 */
export async function getAdventure(
  ctx: UseCaseContext,
  input: unknown,
): Promise<Result<AdventureView>> {
  const parsed = parseInput(getAdventureInput, input);
  if (!parsed.ok) return parsed;
  const { adventureId } = parsed.value;

  const loaded = await ctx.tx(async (tx) => {
    const [row] = await tx
      .select()
      .from(adventure)
      .where(
        and(
          eq(adventure.id, adventureId),
          eq(adventure.learnerId, ctx.learner.id),
        ),
      );
    if (!row) return null;
    const skillRows = await tx
      .select()
      .from(skill)
      .where(eq(skill.adventureId, row.id))
      .orderBy(skill.position);
    const [boss] = await tx
      .select()
      .from(bossQuest)
      .where(eq(bossQuest.adventureId, row.id));
    const data = (await loadProgressData(tx, [row.id])).get(row.id)!;
    // A Skill counts as opened once the Learner has had an Attempt at it, or, in a
    // generated Adventure (whose Lessons are written on first open), once its Lesson exists.
    const skillIds = skillRows.map((s) => s.id);
    const lessonRows =
      row.source === "generated" && skillIds.length
        ? await tx
            .select({ skillId: lesson.skillId })
            .from(lesson)
            .where(inArray(lesson.skillId, skillIds))
        : [];
    const attemptRows = skillIds.length
      ? await tx
          .selectDistinct({ skillId: attempt.skillId })
          .from(attempt)
          .where(inArray(attempt.skillId, skillIds))
      : [];
    const openedIds = new Set([...lessonRows, ...attemptRows].map((r) => r.skillId));
    return { row, skillRows, boss, data, openedIds };
  });
  if (!loaded) return fail("not_found", "Adventure not found.");
  const { row, skillRows, boss, data, openedIds } = loaded;
  const progression = toProgressionInput(data);
  const states = skillStates(progression);
  const prereqs = new Map(data.skills.map((s) => [s.id, s.prerequisites]));

  return ok({
    adventure: {
      id: row.id,
      name: row.name,
      goal: row.goal,
      startingDifficulty: row.startingDifficulty,
      source: row.source,
      completionPercentage: completionPercentage(progression),
      conquered: isConquered(progression),
      xp: adventureXp(progression),
      lastPlayedAt: row.lastPlayedAt.toISOString(),
    },
    skills: skillRows.map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      tier: s.tier,
      xp: skillXp(s.tier),
      questType: s.questType,
      state: states[s.id],
      prerequisites: prereqs.get(s.id) ?? [],
      completionKind: data.completions.get(s.id) ?? null,
      opened: openedIds.has(s.id),
    })),
    bossQuest: {
      name: boss?.name ?? "",
      description: boss?.description ?? "",
      state: bossQuestState(progression),
      knowledgeDone: data.bossParts.has("knowledge"),
      capstoneDone: data.bossParts.has("capstone"),
    },
  });
}
