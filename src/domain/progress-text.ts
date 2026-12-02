/**
 * An Adventure's progress, worded the same wherever the percentage and the Skill
 * count appear together. The percentage counts the Boss Quest as one unit, so
 * the text says it is still to do until the Adventure is Conquered.
 */
export function progressText(progress: {
  completionPercentage: number;
  completedSkills: number;
  skillCount: number;
  conquered: boolean;
}): string {
  const { completionPercentage, completedSkills, skillCount, conquered } = progress;
  const counted = `${completionPercentage}% complete · ${completedSkills} of ${skillCount} Skills`;
  return conquered ? counted : `${counted} · Boss Quest to go`;
}
