import "server-only";
import { cookies } from "next/headers";
import { loadAuthConfig, sessionCookieOptions } from "./config";
import { requestSupabase } from "./session";
import { TEST_SESSION_COOKIE } from "./test-provider";

/** Removes this browser's session cookies. For route handlers and actions. */
export async function endSession(): Promise<void> {
  const config = loadAuthConfig();
  const store = await cookies();
  const expired = { ...sessionCookieOptions(), maxAge: 0 };
  if (config.mode === "supabase") {
    try {
      await requestSupabase(config, store).auth.signOut({ scope: "local" });
    } catch {
      // The session cookies are removed below either way.
    }
    for (const { name } of store.getAll()) {
      if (/^sb-.+-auth-token/.test(name)) store.set(name, "", expired);
    }
  }
  store.set(TEST_SESSION_COOKIE, "", expired);
}
