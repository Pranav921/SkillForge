// Limits for what a Learner types into the Goal form. Pure: the server enforces
// them, and the form reads the same numbers for its input limits.

import { MAX_NAME_LENGTH } from "./limits";

export const STARTING_DIFFICULTIES = ["Beginner", "Intermediate", "Advanced"] as const;
export type StartingDifficulty = (typeof STARTING_DIFFICULTIES)[number];

export const GOAL_MAX_LENGTH = 120;
export const BACKGROUND_MAX_LENGTH = 300;

/**
 * The name a new Adventure gets from its (trimmed) Goal: cut to the editing
 * limit, without half a surrogate pair.
 */
export function adventureNameForGoal(goal: string): string {
  return goal
    .slice(0, MAX_NAME_LENGTH)
    .replace(/[\uD800-\uDBFF]$/, "")
    .trim();
}
