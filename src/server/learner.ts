import { eq } from "drizzle-orm";
import { inLearnerTransaction, type AppDb, type Tx } from "./db/client";
import { learner } from "./db/schema";
import type { UseCaseContext } from "./use-cases/result";

export interface Learner {
  readonly id: string;
  readonly createdAt: Date;
}

/**
 * A context whose every query runs in a transaction bound to `who`. The Learner
 * lives in this object, never in module state.
 */
export function contextFor(db: AppDb, who: Learner): UseCaseContext {
  return { learner: who, tx: (fn) => inLearnerTransaction(db, who.id, fn) };
}

/**
 * The Learner of a verified user id (context.ts is the only caller outside
 * tests), created on first use inside a Learner-bound transaction. Only the id
 * and creation time are stored. Safe under simultaneous first requests.
 *
 * An id with no row is created only if `accountExists` says its account is
 * still there; otherwise the result is null and nothing is written. That call
 * may go over the network, so it runs between two transactions, never inside one.
 */
export async function resolveLearner(
  db: AppDb,
  learnerId: string,
  accountExists: () => Promise<boolean>,
): Promise<Learner | null> {
  const find = async (tx: Tx): Promise<Learner | null> => {
    const [row] = await tx.select().from(learner).where(eq(learner.id, learnerId));
    return row ?? null;
  };
  const existing = await inLearnerTransaction(db, learnerId, find);
  if (existing) return existing;
  if (!(await accountExists())) return null;
  return inLearnerTransaction(db, learnerId, async (tx) => {
    await tx
      .insert(learner)
      .values({ id: learnerId, createdAt: new Date() })
      .onConflictDoNothing();
    return find(tx);
  });
}
