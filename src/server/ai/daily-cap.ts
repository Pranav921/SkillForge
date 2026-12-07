import { sql } from "drizzle-orm";
import { inLearnerTransaction, type AppDb, type Tx } from "../db/client";

/**
 * Runs database work in one short transaction, bound to a Learner when one is
 * given (the reservation functions read the Learner from that binding, never
 * from an argument). Never call an AI provider inside it.
 */
export type RunInTx = <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>;

export function txRunner(db: AppDb, learnerId?: string): RunInTx {
  return (fn) =>
    learnerId === undefined ? db.transaction((tx) => fn(tx)) : inLearnerTransaction(db, learnerId, fn);
}

/** The UTC day of an instant, as YYYY-MM-DD. */
export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/** What the reservation function can answer. */
export type ReserveRefusal = "paused" | "global_cap" | "budget" | "learner_cap" | "no_learner";

export type CapResult = { ok: true } | { ok: false; reason: ReserveRefusal };

export interface CallLimits {
  /** Global provider calls per UTC day. */
  globalCap: number;
  /** Provider calls per Learner per UTC day (ignored without a bound Learner). */
  learnerCap: number;
  /** Global estimated spend per UTC day, in USD. */
  budgetUsd: number;
}

const REFUSALS: readonly string[] = ["paused", "global_cap", "budget", "learner_cap", "no_learner"];

/**
 * Takes one provider call, atomically, in one `SECURITY DEFINER` function: the
 * database pause flag, the global call cap, the global estimated spend and the
 * bound Learner's cap are checked together, and nothing is counted unless all
 * pass. With a cap of K and more than K simultaneous callers, exactly K get
 * `ok: true`. A cap of 0 refuses every call. Anything unexpected refuses.
 */
export async function reserveAiCall(
  run: RunInTx,
  limits: CallLimits,
  now: Date,
): Promise<CapResult> {
  const rows = await run((tx) =>
    tx.execute<{ r: string }>(sql`
      SELECT skillforge.ai_reserve_call(
        ${utcDay(now)}, ${limits.globalCap}, ${limits.learnerCap}, ${String(limits.budgetUsd)}::numeric
      ) AS r`),
  );
  const answer = rows[0]?.r;
  if (answer === "ok") return { ok: true };
  return {
    ok: false,
    reason: REFUSALS.includes(answer ?? "") ? (answer as ReserveRefusal) : "no_learner",
  };
}
