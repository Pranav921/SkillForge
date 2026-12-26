// Which Skills the opening view frames when the whole tree is too small to read. Pure.
import { BOSS_ID } from "@/domain/graph-layout";
import type { GraphBoss, GraphSkill } from "./view-model";

/**
 * The Skills to frame when the whole tree is too small to read: the Available Skills
 * and the Skills they unlock, or the Boss Quest. Narrower sets follow.
 */
export function focusCandidates(
  skills: GraphSkill[],
  boss: GraphBoss,
  nextId: string | undefined,
): string[][] {
  const available = skills.filter((s) => s.state === "available");
  if (available.length === 0) return boss.state === "available" ? [[BOSS_ID]] : [];
  // The Skills that become Available once these are Completed.
  const unlocked = (from: GraphSkill[]) => {
    const ids = new Set(from.map((s) => s.id));
    const done = new Set(skills.filter((s) => s.state === "completed").map((s) => s.id));
    const out = new Set(ids);
    for (const s of skills) {
      if (s.state !== "locked") continue;
      const needsThese = s.prerequisites.some((p) => ids.has(p));
      if (needsThese && s.prerequisites.every((p) => ids.has(p) || done.has(p))) out.add(s.id);
    }
    return [...out];
  };
  const target = skills.find((s) => s.id === (nextId ?? available[0].id));
  // The next Skill always comes with its Prerequisites, in every set.
  const next = new Set<string>(target ? [target.id, ...target.prerequisites] : []);
  const withNext = (ids: string[]) => [...new Set([...ids, ...next])];
  const nextSkills = skills.filter((s) => s.id === target?.id);
  return [
    withNext(unlocked(available)),
    withNext(available.map((s) => s.id)),
    withNext(unlocked(nextSkills)),
    [...next],
  ];
}
