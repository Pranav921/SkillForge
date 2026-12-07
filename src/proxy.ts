import type { NextRequest } from "next/server";
import { ENV } from "@/server/ai/config";
import { refreshSession } from "@/server/auth/refresh";
import { extraHostNames, isAllowedHost } from "@/server/host-check";

// No `matcher`, so this runs for every request: pages, server actions, both API
// routes and static files.
export async function proxy(request: NextRequest) {
  if (isAllowedHost(request.headers.get("host"), extraHostNames(process.env))) {
    return refreshSession(request);
  }
  return new Response(`Forbidden: this Host name is not allowed. See ${ENV.allowedHosts}.`, {
    status: 403,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
