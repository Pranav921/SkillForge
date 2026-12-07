import { redirect } from "next/navigation";
import { signInPath } from "./auth/next-path";
import { getCurrentUser } from "./auth/session";
import { UnauthenticatedError } from "./auth/unauthenticated";
import { getDatabase } from "./db/client";
import { contextFor, resolveLearner } from "./learner";
import { requireRuntimeConfig } from "./runtime-config";
import type { UseCaseContext } from "./use-cases/result";

/** The shown message when the database cannot be reached; never a URL or driver text. */
const DATABASE_UNAVAILABLE = "The database is not available.";

/**
 * Builds the context for a server request: the shared pool plus the Learner of
 * the verified session. Server actions and route handlers call this and pass the
 * result to the use cases. A signed-out request throws `UnauthenticatedError`
 * before the database is touched.
 */
export async function getUseCaseContext(): Promise<UseCaseContext> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthenticatedError();
  requireRuntimeConfig();
  try {
    const { db } = getDatabase();
    return contextFor(db, await resolveLearner(db, user.id));
  } catch {
    // Driver errors can quote connection details; only a fixed message goes on.
    throw new Error(DATABASE_UNAVAILABLE);
  }
}

/** For a protected page: a signed-out visitor goes to sign in and then back to `path`. */
export async function requirePageContext(path: string): Promise<UseCaseContext> {
  const user = await getCurrentUser();
  // Before the redirect: a misconfigured server has nobody signed in, and sending
  // them to sign in would hide that. After the cookie read, so never at build time.
  requireRuntimeConfig();
  if (!user) redirect(signInPath(path));
  return getUseCaseContext();
}
