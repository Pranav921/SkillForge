// Removing an Auth user: the one module that reads the Supabase secret key. That
// key bypasses row-level security, so it is used for this and nothing else.

import "server-only";
import { createClient } from "@supabase/supabase-js";
import { loadAuthConfig, type AuthEnv } from "./config";
import { forgetTestUser } from "./test-provider";

export const SECRET_KEY_ENV = "SUPABASE_SECRET_KEY";

/** The part of the Auth Admin API used here; tests inject a fake. */
export interface AuthAdminClient {
  auth: {
    admin: {
      deleteUser(id: string): Promise<{ error: { code?: string } | null }>;
    };
  };
}

/**
 * True when the secret key is missing or cannot be one (a publishable key, or
 * text with spaces). The key is not returned, so only this module holds it.
 */
export function secretKeyProblem(env: AuthEnv = process.env): boolean {
  const key = env[SECRET_KEY_ENV]?.trim();
  return !key || /\s/.test(key) || key.startsWith("sb_publishable_");
}

export interface DeleteAuthUserOptions {
  env?: AuthEnv;
  createAdmin?: (url: string, secretKey: string) => AuthAdminClient;
}

const createSupabaseAdmin = (url: string, secretKey: string): AuthAdminClient =>
  createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

/** Nothing the provider said, and no id or key, goes into a log. */
function notRemoved(): false {
  console.warn("[skillforge:auth] The Auth user was not removed.");
  return false;
}

/**
 * Deletes the signed-in person's Auth user. Resolves to false when that could not
 * be done, so the caller can offer a retry. A user already gone counts as done.
 */
export async function deleteAuthUser(
  userId: string,
  { env = process.env, createAdmin = createSupabaseAdmin }: DeleteAuthUserOptions = {},
): Promise<boolean> {
  const config = loadAuthConfig(env);
  if (config.mode === "test") {
    forgetTestUser(userId);
    return true;
  }
  const secretKey = env[SECRET_KEY_ENV]?.trim();
  if (config.mode !== "supabase" || !secretKey) return notRemoved();
  try {
    const { error } = await createAdmin(config.url, secretKey).auth.admin.deleteUser(userId);
    return !error || error.code === "user_not_found" ? true : notRemoved();
  } catch {
    return notRemoved();
  }
}
