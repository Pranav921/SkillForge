import { eq, inArray } from "drizzle-orm";
import type { ProgressionInput } from "@/domain/progression";
import type { AppDb } from "../db/client";
import {
  bossPartCompletion,
  completion,
  prerequisite,
  skill,
} from "../db/schema";

export type CompletionKind = "verified" | "self_reported";

export interface AdventureProgressData {
  skills: { id: string; tier: number; prerequisites: string[] }[];
  completions: Map<string, CompletionKind>;
  bossParts: Set<"knowledge" | "capstone">;
}

/**
 * Loads what the progression rules need for the given Adventures. Callers must
 * pass only Adventure ids they have already checked belong to the Learner.
 */
export async function loadProgressData(
  db: AppDb,
  adventureIds: string[],
): Promise<Map<string, AdventureProgressData>> {
  const byAdventure = new Map<string, AdventureProgressData>();
  if (adventureIds.length === 0) return byAdventure;
  for (const id of adventureIds) {
    byAdventure.set(id, {
      skills: [],
      completions: new Map(),
      bossParts: new Set(),
    });
  }
  const skillAdventure = new Map<string, string>();

  const skillRows = await db
    .select({
      id: skill.id,
      adventureId: skill.adventureId,
      tier: skill.tier,
    })
    .from(skill)
    .where(inArray(skill.adventureId, adventureIds))
    .orderBy(skill.position);
  for (const r of skillRows) {
    skillAdventure.set(r.id, r.adventureId);
    byAdventure
      .get(r.adventureId)!
      .skills.push({ id: r.id, tier: r.tier, prerequisites: [] });
  }

  const prereqRows = await db
    .select({
      skillId: prerequisite.skillId,
      prerequisiteSkillId: prerequisite.prerequisiteSkillId,
    })
    .from(prerequisite)
    .innerJoin(skill, eq(prerequisite.skillId, skill.id))
    .where(inArray(skill.adventureId, adventureIds));
  for (const r of prereqRows) {
    const data = byAdventure.get(skillAdventure.get(r.skillId)!)!;
    data.skills
      .find((s) => s.id === r.skillId)!
      .prerequisites.push(r.prerequisiteSkillId);
  }

  const completionRows = await db
    .select({ skillId: completion.skillId, kind: completion.kind })
    .from(completion)
    .innerJoin(skill, eq(completion.skillId, skill.id))
    .where(inArray(skill.adventureId, adventureIds));
  for (const r of completionRows) {
    byAdventure
      .get(skillAdventure.get(r.skillId)!)!
      .completions.set(r.skillId, r.kind);
  }

  const bossRows = await db
    .select({
      adventureId: bossPartCompletion.adventureId,
      part: bossPartCompletion.part,
    })
    .from(bossPartCompletion)
    .where(inArray(bossPartCompletion.adventureId, adventureIds));
  for (const r of bossRows) byAdventure.get(r.adventureId)!.bossParts.add(r.part);

  return byAdventure;
}

export function toProgressionInput(
  data: AdventureProgressData,
): ProgressionInput {
  return {
    skills: data.skills,
    // An array, not an iterator: the rules read it more than once.
    completedSkillIds: [...data.completions.keys()],
    boss: {
      knowledgeDone: data.bossParts.has("knowledge"),
      capstoneDone: data.bossParts.has("capstone"),
    },
  };
}
