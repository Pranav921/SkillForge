import { eq } from "drizzle-orm";
import { inLearnerTransaction, type AppDb } from "./db/client";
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
 */
export async function resolveLearner(db: AppDb, learnerId: string): Promise<Learner> {
  return inLearnerTransaction(db, learnerId, async (tx) => {
    const find = () => tx.select().from(learner).where(eq(learner.id, learnerId));
    const [existing] = await find();
    if (existing) return existing;
    await tx
      .insert(learner)
      .values({ id: learnerId, createdAt: new Date() })
      .onConflictDoNothing();
    const [created] = await find();
    return created;
  });
}
