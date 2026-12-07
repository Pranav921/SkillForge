import { getAiRuntime } from "@/server/ai/instance";
import { routeContext } from "@/server/auth/route";
import { guardJsonRequest } from "@/server/request-guard";
import { generateAdventure } from "@/server/use-cases/generate-adventure";

// Generation is a route handler, not a server action, so the browser can call
// it with an abortable request. The request's abort signal goes into the
// pipeline, which passes it to the provider. The Learner is resolved here on
// the server and the provider comes from server configuration; neither is read
// from the request body. The guard rejects cross-origin, non-JSON and oversized
// requests before anything else runs; a signed-out request then gets 401 before
// any database or AI work.

// A generation can take minutes (Vercel's Hobby maximum).
export const maxDuration = 300;

export async function POST(request: Request) {
  const guarded = await guardJsonRequest(request);
  if (!guarded.ok) return guarded.response;

  const session = await routeContext();
  if (!session.ok) return session.response;

  const result = await generateAdventure(session.ctx, guarded.body, {
    runtime: await getAiRuntime(),
    abortSignal: request.signal,
  });
  if (!result.ok) return Response.json({ error: result.error }, { status: 400 });
  return Response.json(result.value);
}
