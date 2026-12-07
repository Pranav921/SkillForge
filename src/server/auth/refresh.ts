// Session refresh for src/proxy.ts, as the Supabase SSR guide describes. It is
// not an authorization check: every page, action and route verifies on its own.

import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { loadAuthConfig } from "./config";
import { createSupabase, type CookieToSet } from "./supabase";

export async function refreshSession(request: NextRequest): Promise<NextResponse> {
  const config = loadAuthConfig();
  if (config.mode !== "supabase" || request.nextUrl.pathname.startsWith("/_next/")) {
    return NextResponse.next();
  }

  const cookies = new Map<string, CookieToSet>();
  const headers: Record<string, string> = {};
  let response = NextResponse.next({ request });
  try {
    const supabase = createSupabase(config, {
      getAll: () => request.cookies.getAll(),
      setAll: (list, given) => {
        for (const cookie of list) {
          // The page rendered for this request reads the refreshed session.
          request.cookies.set(cookie.name, cookie.value);
          cookies.set(cookie.name, cookie);
        }
        Object.assign(headers, given);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookies.values()) {
          response.cookies.set(name, value, options);
        }
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    });
    await supabase.auth.getClaims();
  } catch {
    // Nothing is logged; the request goes on and is verified where it lands.
  }
  return response;
}
