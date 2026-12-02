import { getDatabase } from "./db/client";
import { resolveLearner } from "./learner";
import type { UseCaseContext } from "./use-cases/result";

/**
 * Builds the context for a server request: the shared database plus the Learner
 * the server itself resolved. Server actions and route handlers call this and
 * pass the result to the use cases.
 */
export async function getUseCaseContext(): Promise<UseCaseContext> {
  const { db } = await getDatabase();
  return { db, learner: await resolveLearner(db) };
}
