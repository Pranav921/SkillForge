// The one place a Supabase client is made. It runs on the server only and uses
// the publishable key. A new client is made for every request.

import "server-only";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { sessionCookieOptions, type AuthConfig } from "./config";

export type SupabaseConfig = Extract<AuthConfig, { mode: "supabase" }>;

export interface CookieToSet {
  name: string;
  value: string;
  options: CookieOptions;
}

export interface CookieAccess {
  getAll(): { name: string; value: string }[];
  /** `headers` stop any cache from storing a response that sets session cookies. */
  setAll(cookies: CookieToSet[], headers: Record<string, string>): void;
}

export function createSupabase(config: SupabaseConfig, cookies: CookieAccess) {
  const required = sessionCookieOptions();
  return createServerClient(config.url, config.publishableKey, {
    cookieOptions: required,
    cookies: {
      getAll: () => cookies.getAll(),
      setAll: (list, headers) =>
        cookies.setAll(
          list.map((cookie) => ({ ...cookie, options: { ...cookie.options, ...required } })),
          headers ?? {},
        ),
    },
  });
}
