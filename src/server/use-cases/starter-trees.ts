import { randomUUID } from "node:crypto";
import type { BatchItem } from "drizzle-orm/batch";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { numberedName } from "@/domain/limits";
import {
  loadAllStarterTrees,
  loadStarterTreeById,
  type StartingDifficulty,
} from "../starter-trees";
import {
  adventure,
  bossQuest,
  bossQuestVersion,
  lesson,
  prerequisite,
  questVersion,
  skill,
} from "../db/schema";
import {
  fail,
  idSchema,
  ok,
  parseInput,
  type Result,
  type UseCaseContext,
} from "./result";

export interface StarterTreeSummary {
  id: string;
  title: string;
  startingDifficulty: StartingDifficulty;
  description: string;
  skillCount: number;
  /**
   * The Learner's most recently played Adventure started from this Starter Tree
   * (by its stored `source`), or null when they have none.
   */
  existingAdventure: { id: string; name: string } | null;
}

const noInput = z.strictObject({}).optional();

/** Lists the Starter Trees, each loaded and validated through ticket 01's loader. */
export async function listStarterTrees(
  ctx: UseCaseContext,
  input?: unknown,
): Promise<Result<StarterTreeSummary[]>> {
  const parsed = parseInput(noInput, input);
  if (!parsed.ok) return parsed;

  const owned = await ctx.db
    .select({ id: adventure.id, name: adventure.name, source: adventure.source })
    .from(adventure)
    .where(eq(adventure.learnerId, ctx.learner.id))
    .orderBy(desc(adventure.lastPlayedAt), desc(adventure.createdAt));

  const summaries: StarterTreeSummary[] = [];
  for (const loaded of loadAllStarterTrees()) {
    if (!loaded.ok) {
      // A tree that fails validation is left out and logged; the app keeps working.
      console.error(
        `Starter Tree "${loaded.id}" failed validation and was left out of the catalog.`,
        loaded.violations,
      );
      continue;
    }
    const t = loaded.value;
    const existing = owned.find((a) => a.source === t.id);
    summaries.push({
      id: t.id,
      title: t.title,
      startingDifficulty: t.startingDifficulty,
      description: t.description,
      skillCount: t.tree.outline.skills.length,
      existingAdventure: existing ? { id: existing.id, name: existing.name } : null,
    });
  }
  return ok(summaries);
}

const startAdventureInput = z.strictObject({ starterTreeId: idSchema });

/**
 * Copies a Starter Tree into a new Adventure owned by the resolved Learner.
 * Nothing is shared with the Starter Tree or with other Adventures: every row
 * gets a fresh id. The copy is written in one atomic batch.
 */
export async function startAdventure(
  ctx: UseCaseContext,
  input: unknown,
): Promise<Result<{ adventureId: string }>> {
  const parsed = parseInput(startAdventureInput, input);
  if (!parsed.ok) return parsed;

  const loaded = loadStarterTreeById(parsed.value.starterTreeId);
  if (!loaded) return fail("not_found", "Starter Tree not found.");
  if (!loaded.ok) {
    return fail(
      "starter_tree_invalid",
      `Starter Tree "${loaded.id}" failed validation.`,
    );
  }
  const { id: treeId, title, startingDifficulty, tree } = loaded.value;

  const now = (ctx.now ?? (() => new Date()))();
  const adventureId = randomUUID();
  const skillIds = new Map(tree.outline.skills.map((s) => [s.id, randomUUID()]));
  const boss = tree.outline.bossQuests[0];
  const owned = await ctx.db
    .select({ name: adventure.name })
    .from(adventure)
    .where(eq(adventure.learnerId, ctx.learner.id));
  // Copies are told apart by a number in the name.
  const name = numberedName(
    title,
    owned.map((a) => a.name),
  );

  const statements: BatchItem<"sqlite">[] = [
    ctx.db.insert(adventure).values({
      id: adventureId,
      learnerId: ctx.learner.id,
      name,
      goal: title,
      startingDifficulty,
      background: null,
      source: treeId,
      createdAt: now,
      lastPlayedAt: now,
    }),
    ctx.db.insert(skill).values(
      tree.outline.skills.map((s, position) => ({
        id: skillIds.get(s.id)!,
        adventureId,
        position,
        name: s.name,
        description: s.description,
        objectives: [...s.learningObjectives],
        tier: s.tier,
        questType: s.questType as "knowledge" | "practical",
        contentState: "generated" as const,
      })),
    ),
  ];

  const prereqs = tree.outline.skills.flatMap((s) =>
    s.prerequisites.map((p) => ({
      skillId: skillIds.get(s.id)!,
      prerequisiteSkillId: skillIds.get(p)!,
    })),
  );
  if (prereqs.length > 0) statements.push(ctx.db.insert(prerequisite).values(prereqs));

  statements.push(
    ctx.db.insert(lesson).values(
      tree.outline.skills.map((s) => {
        const l = tree.skills[s.id].lesson;
        return {
          skillId: skillIds.get(s.id)!,
          body: l.body,
          searchPhrases: [...l.searchPhrases],
          links: tree.links?.[s.id] ?? null,
        };
      }),
    ),
    ctx.db.insert(questVersion).values(
      tree.outline.skills.map((s) => ({
        id: randomUUID(),
        skillId: skillIds.get(s.id)!,
        version: 1,
        content: structuredClone(tree.skills[s.id].quest),
        isCurrent: true,
        createdAt: now,
      })),
    ),
    ctx.db.insert(bossQuest).values({
      adventureId,
      name: boss.name,
      description: boss.description,
      capstoneTask: tree.bossQuest.capstoneTask,
    }),
    ctx.db.insert(bossQuestVersion).values({
      id: randomUUID(),
      adventureId,
      version: 1,
      content: structuredClone({ questions: tree.bossQuest.questions }),
      isCurrent: true,
      createdAt: now,
    }),
  );

  await ctx.db.batch(
    statements as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]],
  );
  return ok({ adventureId });
}
