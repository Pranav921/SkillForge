import { redirect } from "next/navigation";
import { cache } from "react";
import { signInPath } from "./auth/next-path";
import { accountExists, getCurrentUser } from "./auth/session";
import { UnauthenticatedError } from "./auth/unauthenticated";
import type { SignedInUser } from "./auth/user";
import { getDatabase } from "./db/client";
import { contextFor, resolveLearner } from "./learner";
import { checkRuntimeConfig, requireRuntimeConfig } from "./runtime-config";
import type { UseCaseContext } from "./use-cases/result";

/** The shown message when the database cannot be reached; never a URL or driver text. */
const DATABASE_UNAVAILABLE = "The database is not available.";

/**
 * Builds the context for a server request: the shared pool plus the Learner of
 * the verified session. Server actions and route handlers call this and pass the
 * result to the use cases. A signed-out request throws `UnauthenticatedError`
 * before the database is touched; so does a deleted account's leftover session,
 * for which nothing is written.
 */
export async function getUseCaseContext(): Promise<UseCaseContext> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthenticatedError();
  requireRuntimeConfig();
  let context: UseCaseContext | null;
  try {
    const { db } = getDatabase();
    const who = await resolveLearner(db, user.id, () => accountExists(user.id));
    context = who && contextFor(db, who);
  } catch {
    // Driver errors can quote connection details; only a fixed message goes on.
    throw new Error(DATABASE_UNAVAILABLE);
  }
  if (!context) throw new UnauthenticatedError();
  return context;
}

/**
 * Who a page should treat as signed in: the verified user, unless their account
 * is gone. On a misconfigured server the user is returned unchecked, so the page
 * goes on to its error view. Cached for one render.
 */
export const getSignedInUser = cache(async (): Promise<SignedInUser | null> => {
  const user = await getCurrentUser();
  if (!user || checkRuntimeConfig().length > 0) return user;
  try {
    await getUseCaseContext();
  } catch (error) {
    if (error instanceof UnauthenticatedError) return null;
    throw error;
  }
  return user;
});

/** For a protected page: a signed-out visitor goes to sign in and then back to `path`. */
export async function requirePageContext(path: string): Promise<UseCaseContext> {
  const user = await getCurrentUser();
  // Before the redirect: a misconfigured server has nobody signed in, and sending
  // them to sign in would hide that. After the cookie read, so never at build time.
  requireRuntimeConfig();
  if (!user) redirect(signInPath(path));
  try {
    return await getUseCaseContext();
  } catch (error) {
    if (error instanceof UnauthenticatedError) redirect(signInPath(path));
    throw error;
  }
}
