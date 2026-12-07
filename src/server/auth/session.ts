// The auth gateway: who is making this request. Authorization (what they may
// do) stays in the use cases and row-level security.

import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { loadAuthConfig } from "./config";
import { createSupabase, type SupabaseConfig } from "./supabase";
import { readTestSession, TEST_SESSION_COOKIE, testUserExists } from "./test-provider";
import { userFromClaims, type SignedInUser } from "./user";

type CookieStore = Awaited<ReturnType<typeof cookies>>;

/** A Supabase client on this request's cookies. */
export function requestSupabase(
  config: SupabaseConfig,
  store: CookieStore,
  onHeaders?: (headers: Record<string, string>) => void,
) {
  return createSupabase(config, {
    getAll: () => store.getAll(),
    setAll: (list, headers) => {
      onHeaders?.(headers);
      try {
        for (const { name, value, options } of list) store.set(name, value, options);
      } catch {
        // A Server Component cannot set cookies; src/proxy.ts refreshes the session.
      }
    },
  });
}

/**
 * The verified signed-in user, or null. Any error means signed out, and nothing
 * about the token, cookies or claims is logged. Cached for one render.
 */
export const getCurrentUser = cache(async (): Promise<SignedInUser | null> => {
  // Outside the `try`: this is what tells Next.js the result is per request.
  const store = await cookies();
  const config = loadAuthConfig();
  if (config.mode === "test") return readTestSession(store.get(TEST_SESSION_COOKIE)?.value);
  if (config.mode !== "supabase") return null;
  try {
    // `getClaims` verifies the token; `getSession` would trust the cookie.
    const { data, error } = await requestSupabase(config, store).auth.getClaims();
    return error || !data ? null : userFromClaims(data.claims);
  } catch {
    return null;
  }
});

/**
 * Asks the auth provider whether the signed-in account still exists: a verified
 * token outlives a deleted account. Called only before a Learner is created, and
 * never inside a transaction. Any doubt, or any error, means no.
 */
export async function accountExists(userId: string): Promise<boolean> {
  const config = loadAuthConfig();
  if (config.mode === "test") return testUserExists(userId);
  if (config.mode !== "supabase") return false;
  try {
    // Unlike `getClaims`, `getUser` always asks the Auth server.
    const { data, error } = await requestSupabase(config, await cookies()).auth.getUser();
    return !error && data.user?.id === userId;
  } catch {
    return false;
  }
}
