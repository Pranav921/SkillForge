/** Length limits for names and descriptions, generated and edited text alike. */
export const MAX_NAME_LENGTH = 80;
export const MAX_DESCRIPTION_LENGTH = 500;

/**
 * `name`, or "name (2)", "name (3)" and so on: the first that is not taken. A long
 * name is shortened so the number still fits within the name limit.
 */
export function numberedName(name: string, taken: readonly string[]): string {
  const used = new Set(taken);
  let candidate = name;
  for (let n = 2; used.has(candidate); n++) {
    const suffix = ` (${n})`;
    candidate = name.slice(0, MAX_NAME_LENGTH - suffix.length).trimEnd() + suffix;
  }
  return candidate;
}

/** What is wrong with a name the Learner typed, in plain words, or null. */
export function nameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Enter a name.";
  if (trimmed.length > MAX_NAME_LENGTH) {
    return `Use a name of ${MAX_NAME_LENGTH} characters or fewer.`;
  }
  return null;
}
