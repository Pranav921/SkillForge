import { NextResponse, type NextRequest } from "next/server";
import { ENV } from "@/server/ai/config";
import { refreshSession } from "@/server/auth/refresh";
import { extraHostNames, isAllowedHost } from "@/server/host-check";

/**
 * No shared or browser cache may keep a response: any of them can hold one
 * person's data. Next.js keeps this header over its own in production (its dev
 * server writes `no-store` on pages). Build assets are public and stay cached.
 *
 * Server Action responses differ: Next.js overwrites this header with its own
 * `no-cache, no-store, max-age=0, must-revalidate`. `no-store` already forbids
 * every cache from keeping them; `e2e/isolation.spec.ts` checks what is sent.
 */
function forbidCaching(request: NextRequest, response: Response) {
  if (request.nextUrl.pathname.startsWith("/_next/")) return;
  const current = response.headers.get("cache-control") ?? "";
  // The session refresh may already have set a stricter one.
  if (current.includes("private") && current.includes("no-store")) return;
  response.headers.set("cache-control", "private, no-store");
}

// No `matcher`, so this runs for every request: pages, server actions, both API
// routes and static files.
export async function proxy(request: NextRequest) {
  // The image optimizer reads its source file through an internal request that
  // has no Host header. Only that, for public build images, skips the check.
  const host = request.headers.get("host");
  if (host === null && request.nextUrl.pathname.startsWith("/_next/static/media/")) {
    return NextResponse.next();
  }
  if (isAllowedHost(host, extraHostNames(process.env))) {
    const response = await refreshSession(request);
    forbidCaching(request, response);
    return response;
  }
  return new Response(`Forbidden: this Host name is not allowed. See ${ENV.allowedHosts}.`, {
    status: 403,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
