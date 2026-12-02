import { getAiRuntime } from "@/server/ai/instance";
import { getUseCaseContext } from "@/server/context";
import { guardJsonRequest } from "@/server/request-guard";
import { regenerateQuest } from "@/server/use-cases/regenerate-quest";

// Regeneration is a route handler, not a server action, so the browser can call
// it with an abortable request whose signal reaches the provider call. The
// Learner is resolved here on the server and the provider comes from server
// configuration; neither is read from the request body. The guard rejects
// cross-origin, non-JSON and oversized requests before anything else runs.

export async function POST(request: Request) {
  const guarded = await guardJsonRequest(request);
  if (!guarded.ok) return guarded.response;

  const runtime = await getAiRuntime().catch(() => undefined);
  const result = await regenerateQuest(await getUseCaseContext(), guarded.body, {
    runtime,
    abortSignal: request.signal,
  });
  if (!result.ok) {
    return Response.json(
      { error: result.error },
      { status: result.error.code === "not_found" ? 404 : 400 },
    );
  }
  return Response.json(result.value);
}
