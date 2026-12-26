/** Whether an Adventure's Goal line adds nothing: it equals the name, ignoring a " (2)" suffix. */
export function goalRepeatsName(name: string, goal: string): boolean {
  const base = (s: string) => s.trim().replace(/\s*\(\d+\)$/, "").toLowerCase();
  return base(name) === base(goal);
}
