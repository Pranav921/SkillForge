import { endSession } from "@/server/auth/sign-out";
import { isSameOrigin, seeOther } from "@/server/request-guard";

// A route handler rather than a server action, so the browser's own form post
// loads a new document: nothing the last person saw stays in the client's router
// cache or hidden pages. It reads and writes no database.

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return new Response("Forbidden", { status: 403 });
  await endSession();
  return seeOther("/");
}
