import { getAiRuntime } from "@/server/ai/instance";
import { getUseCaseContext } from "@/server/context";
import { guardJsonRequest } from "@/server/request-guard";
import { generateAdventure } from "@/server/use-cases/generate-adventure";

// Generation is a route handler, not a server action, so the browser can call
// it with an abortable request. The request's abort signal goes into the
// pipeline, which passes it to the provider. The Learner is resolved here on
// the server and the provider comes from server configuration; neither is read
// from the request body. The guard rejects cross-origin, non-JSON and oversized
// requests before anything else runs.

export async function POST(request: Request) {
  const guarded = await guardJsonRequest(request);
  if (!guarded.ok) return guarded.response;

  const result = await generateAdventure(await getUseCaseContext(), guarded.body, {
    runtime: await getAiRuntime(),
    abortSignal: request.signal,
  });
  if (!result.ok) return Response.json({ error: result.error }, { status: 400 });
  return Response.json(result.value);
}
