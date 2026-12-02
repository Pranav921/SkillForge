// Progression rules. Pure: everything is computed from a Skill Tree and its
// Completions, never stored and never read from the client (ADR-0003).

export const TIER_XP: Record<1 | 2 | 3, number> = { 1: 100, 2: 150, 3: 200 };
export const CONQUERED_XP = 500;
export const LEVEL_XP_FACTOR = 100;

export type SkillState = "locked" | "available" | "completed";
export type BossQuestState = "locked" | "available";

export interface ProgressionSkill {
  id: string;
  tier: number;
  prerequisites: string[];
}

export interface BossProgress {
  knowledgeDone: boolean;
  capstoneDone: boolean;
}

export interface ProgressionInput {
  skills: ProgressionSkill[];
  /** Ids of Skills that have a Completion (Verified or Self-reported alike). */
  completedSkillIds: Iterable<string>;
  boss: BossProgress;
}

export function skillStates(
  input: ProgressionInput,
): Record<string, SkillState> {
  const done = new Set(input.completedSkillIds);
  const states: Record<string, SkillState> = {};
  for (const s of input.skills) {
    if (done.has(s.id)) states[s.id] = "completed";
    else if (s.prerequisites.every((p) => done.has(p)))
      states[s.id] = "available";
    else states[s.id] = "locked";
  }
  return states;
}

export function bossQuestState(input: ProgressionInput): BossQuestState {
  const done = new Set(input.completedSkillIds);
  return input.skills.every((s) => done.has(s.id)) ? "available" : "locked";
}

export function isConquered(input: ProgressionInput): boolean {
  return (
    bossQuestState(input) === "available" &&
    input.boss.knowledgeDone &&
    input.boss.capstoneDone
  );
}

export function skillXp(tier: number): number {
  return TIER_XP[tier as 1 | 2 | 3] ?? 0;
}

export function adventureXp(input: ProgressionInput): number {
  const done = new Set(input.completedSkillIds);
  let xp = 0;
  for (const s of input.skills) if (done.has(s.id)) xp += skillXp(s.tier);
  if (isConquered(input)) xp += CONQUERED_XP;
  return xp;
}

export function totalXp(adventures: ProgressionInput[]): number {
  return adventures.reduce((sum, a) => sum + adventureXp(a), 0);
}

/** Highest L where 100 × L × (L − 1) ≤ xp. */
export function levelForXp(xp: number): number {
  let level = 1;
  while (LEVEL_XP_FACTOR * (level + 1) * level <= xp) level++;
  return level;
}

export function reachedNewLevel(xpBefore: number, xpAfter: number): boolean {
  return levelForXp(xpAfter) > levelForXp(xpBefore);
}

/** How many of the Skill Tree's Skills are Completed (the Boss Quest is not a Skill). */
export function completedSkillCount(input: ProgressionInput): number {
  const done = new Set(input.completedSkillIds);
  return input.skills.filter((s) => done.has(s.id)).length;
}

/** Each Skill counts as one unit, plus the Boss Quest as one unit. Whole percent. */
export function completionPercentage(input: ProgressionInput): number {
  const done = new Set(input.completedSkillIds);
  const units = input.skills.length + 1;
  const complete =
    input.skills.filter((s) => done.has(s.id)).length +
    (isConquered(input) ? 1 : 0);
  return Math.floor((complete * 100) / units);
}
