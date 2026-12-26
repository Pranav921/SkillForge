import type { Result } from "@/server/use-cases/result";

export type ContinueChoice<V> =
  | { kind: "continue"; view: V }
  | { kind: "all-conquered" }
  | { kind: "none" };

/**
 * Which panel Home shows. `view` is the read of the resumable Adventure, or null when there is
 * none (every Adventure is Conquered). An Adventure deleted between the list and its read
 * gives no panel; any other error throws.
 */
export function chooseContinuePanel<V>(view: Result<V> | null): ContinueChoice<V> {
  if (view === null) return { kind: "all-conquered" };
  if (view.ok) return { kind: "continue", view: view.value };
  if (view.error.code === "not_found") return { kind: "none" };
  throw new Error(view.error.message);
}
