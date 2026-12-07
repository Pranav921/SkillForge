"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { loadAuthConfig, sessionCookieOptions } from "@/server/auth/config";
import { safeNextPath, signInPath } from "@/server/auth/next-path";
import { requestSupabase } from "@/server/auth/session";
import { TEST_SESSION_COOKIE, testSessionValue } from "@/server/auth/test-provider";
import { extraHostNames, isAllowedHost } from "@/server/host-check";

// Signing in and out. These are the only actions a signed-out visitor may use,
// and none of them reads or writes the database.

const TEST_SESSION_SECONDS = 7 * 24 * 60 * 60;

/** This request's own origin, if its Host is allowed and its Origin agrees. */
async function ownOrigin(): Promise<string | null> {
  const sent = await headers();
  const host = sent.get("host");
  const origin = sent.get("origin");
  if (!host || !origin || !isAllowedHost(host, extraHostNames(process.env))) return null;
  try {
    const url = new URL(origin);
    const web = url.protocol === "http:" || url.protocol === "https:";
    return web && url.host === host.toLowerCase() ? url.origin : null;
  } catch {
    return null;
  }
}

export async function signInWithProviderAction(formData: FormData): Promise<void> {
  const next = safeNextPath(formData.get("next"));
  const provider = formData.get("provider");
  const config = loadAuthConfig();
  if (config.mode !== "supabase") redirect(signInPath(next));
  const origin = await ownOrigin();
  let url: string | null = null;
  if (origin && (provider === "google" || provider === "github")) {
    try {
      const supabase = requestSupabase(config, await cookies());
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}` },
      });
      url = error ? null : data.url;
    } catch {
      // Provider text is never shown or logged.
    }
  }
  redirect(url ?? "/sign-in?error=start");
}

export async function signInTestUserAction(formData: FormData): Promise<void> {
  const next = safeNextPath(formData.get("next"));
  if (loadAuthConfig().mode !== "test") redirect(signInPath(next));
  const value = testSessionValue(String(formData.get("name") ?? ""));
  if (!value) redirect(`${signInPath(next)}&error=name`);
  (await cookies()).set(TEST_SESSION_COOKIE, value, {
    ...sessionCookieOptions(),
    maxAge: TEST_SESSION_SECONDS,
  });
  redirect(next);
}

export async function signOutAction(): Promise<void> {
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
  redirect("/");
}
