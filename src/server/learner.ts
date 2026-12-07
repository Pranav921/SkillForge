import { eq } from "drizzle-orm";
import { inLearnerTransaction, type AppDb } from "./db/client";
import { learner } from "./db/schema";
import type { UseCaseContext } from "./use-cases/result";

/** The single Learner of a local install (ADR-0002). */
export const LOCAL_LEARNER_ID = "local";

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
 * The only source of the current Learner. Until Supabase Auth (ticket 04) this
 * only ever returns the local Learner, creating it on first use inside a
 * Learner-bound transaction. The client never supplies a Learner identity.
 */
export async function resolveLearner(db: AppDb): Promise<Learner> {
  return inLearnerTransaction(db, LOCAL_LEARNER_ID, async (tx) => {
    const find = () =>
      tx.select().from(learner).where(eq(learner.id, LOCAL_LEARNER_ID));
    const [existing] = await find();
    if (existing) return existing;
    await tx
      .insert(learner)
      .values({ id: LOCAL_LEARNER_ID, createdAt: new Date() })
      .onConflictDoNothing();
    const [created] = await find();
    return created;
  });
}
