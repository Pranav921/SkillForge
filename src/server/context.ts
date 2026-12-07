import { getDatabase } from "./db/client";
import { contextFor, resolveLearner } from "./learner";
import type { UseCaseContext } from "./use-cases/result";

/** The shown message when the database cannot be reached; never a URL or driver text. */
const DATABASE_UNAVAILABLE = "The database is not available.";

/**
 * Builds the context for a server request: the shared pool plus the Learner
 * the server itself resolved. Server actions and route handlers call this and
 * pass the result to the use cases.
 */
export async function getUseCaseContext(): Promise<UseCaseContext> {
  try {
    const { db } = getDatabase();
    return contextFor(db, await resolveLearner(db));
  } catch {
    // Driver errors can quote connection details; only a fixed message goes on.
    throw new Error(DATABASE_UNAVAILABLE);
  }
}
