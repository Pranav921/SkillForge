import { NextResponse, type NextRequest } from "next/server";
import { ENV } from "@/server/ai/config";
import { isAllowedHost } from "@/server/host-check";

// No `matcher`, so this runs for every request: pages, server actions, both API
// routes and static files.
export function proxy(request: NextRequest) {
  if (isAllowedHost(request.headers.get("host"), process.env[ENV.allowedHosts])) {
    return NextResponse.next();
  }
  return new Response(`Forbidden: this Host name is not allowed. See ${ENV.allowedHosts}.`, {
    status: 403,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
