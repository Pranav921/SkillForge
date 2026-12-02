import { eq } from "drizzle-orm";
import type { AppDb } from "./db/client";
import { learner } from "./db/schema";

/** The single Learner of a local install (ADR-0002). */
export const LOCAL_LEARNER_ID = "local";

export interface Learner {
  readonly id: string;
  readonly createdAt: Date;
}

/**
 * The only source of the current Learner. The client never supplies a Learner
 * identity; in M0-M6 this only ever returns the local Learner, creating it on
 * first use. Anonymous sessions for a public deployment would plug in here.
 */
export async function resolveLearner(db: AppDb): Promise<Learner> {
  const find = () =>
    db.select().from(learner).where(eq(learner.id, LOCAL_LEARNER_ID));
  const [existing] = await find();
  if (existing) return existing;
  await db
    .insert(learner)
    .values({ id: LOCAL_LEARNER_ID, createdAt: new Date() })
    .onConflictDoNothing();
  const [created] = await find();
  return created;
}
