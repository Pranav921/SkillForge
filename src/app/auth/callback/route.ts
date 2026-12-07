import { cookies } from "next/headers";
import { loadAuthConfig } from "@/server/auth/config";
import { safeNextPath } from "@/server/auth/next-path";
import { requestSupabase } from "@/server/auth/session";

// Where Google or GitHub sends the person back (PKCE). It always answers with a
// redirect, so there is never a blank page, and it repeats nothing from the
// provider or the query.

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const code = query.get("code");
  const next = safeNextPath(query.get("next"));
  const cacheHeaders: Record<string, string> = { "Cache-Control": "private, no-store" };
  let target = "/sign-in?error=callback";

  const config = loadAuthConfig();
  if (code && config.mode === "supabase") {
    const store = await cookies();
    try {
      const supabase = requestSupabase(config, store, (given) =>
        Object.assign(cacheHeaders, given),
      );
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) target = next;
    } catch {
      // The fixed message above.
    }
  }
  // A relative Location stays on whatever origin the browser used.
  return new Response(null, { status: 303, headers: { ...cacheHeaders, Location: target } });
}
