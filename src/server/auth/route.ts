import { getUseCaseContext } from "../context";
import type { UseCaseContext } from "../use-cases/result";
import { UnauthenticatedError } from "./unauthenticated";

/** A route handler's context, or the 401 answer for a signed-out request. */
export async function routeContext(): Promise<
  { ok: true; ctx: UseCaseContext } | { ok: false; response: Response }
> {
  try {
    return { ok: true, ctx: await getUseCaseContext() };
  } catch (error) {
    if (!(error instanceof UnauthenticatedError)) throw error;
    const { code, message } = error;
    return { ok: false, response: Response.json({ error: { code, message } }, { status: 401 }) };
  }
}
