// The Skill Tree as a path: a Skill's Prerequisite chain, what it unlocks and the List's
// grouping. Pure (no framework, database or AI imports).
import { BOSS_ID, prerequisiteOrder, type LayoutSkill } from "./graph-layout";
import type { SkillState } from "./progression";

export interface PathSkill extends LayoutSkill {
  state: SkillState;
}

/**
 * Every ancestor of a Skill (its Prerequisites, their Prerequisites, and so on), once
 * each, in Prerequisite order. The Boss Quest needs every Skill. An unknown id, and a
 * Skill with no Prerequisites, have no chain.
 */
export function prerequisiteChain<T extends LayoutSkill>(skills: T[], id: string): T[] {
  if (id === BOSS_ID) return prerequisiteOrder(skills);
  const byId = new Map(skills.map((s) => [s.id, s]));
  if (!byId.has(id)) return [];
  const seen = new Set<string>();
  const visit = (skillId: string) => {
    for (const p of byId.get(skillId)?.prerequisites ?? []) {
      if (seen.has(p) || p === id || !byId.has(p)) continue;
      seen.add(p);
      visit(p);
    }
  };
  visit(id);
  return prerequisiteOrder(skills).filter((s) => seen.has(s.id));
}

/** The Skills that list this one as a Prerequisite, in Prerequisite order. */
export function directUnlocks<T extends LayoutSkill>(skills: T[], id: string): T[] {
  if (id === BOSS_ID || !skills.some((s) => s.id === id)) return [];
  return prerequisiteOrder(skills).filter((s) => s.id !== id && s.prerequisites.includes(id));
}

export interface SkillGroups<T> {
  /** The Recommended next Skill first, then the other Available Skills. */
  upNext: T[];
  locked: T[];
  completed: T[];
}

/** The List's groups, each in Prerequisite order. */
export function groupSkills<T extends PathSkill>(
  skills: T[],
  nextSkillId: string | undefined,
): SkillGroups<T> {
  const ordered = prerequisiteOrder(skills);
  const available = ordered.filter((s) => s.state === "available");
  const next = available.filter((s) => s.id === nextSkillId);
  return {
    upNext: [...next, ...available.filter((s) => s.id !== nextSkillId)],
    locked: ordered.filter((s) => s.state === "locked"),
    completed: ordered.filter((s) => s.state === "completed"),
  };
}
