// How far through its current Level a total XP is. Pure; used by the XP bar.
import { LEVEL_XP_FACTOR, levelForXp } from "./progression";

export interface LevelProgress {
  level: number;
  /** XP earned since this Level began. */
  xpIntoLevel: number;
  /** XP between the start of this Level and the next. */
  xpForLevel: number;
}

export function levelProgress(xp: number): LevelProgress {
  const level = levelForXp(xp);
  const start = LEVEL_XP_FACTOR * level * (level - 1);
  const next = LEVEL_XP_FACTOR * (level + 1) * level;
  return { level, xpIntoLevel: xp - start, xpForLevel: next - start };
}
