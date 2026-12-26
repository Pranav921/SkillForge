import { cache } from "react";
import { getUseCaseContext } from "./context";
import { getDashboard } from "./use-cases/adventures";

/**
 * The signed-in Learner's dashboard, read once per request: Home and the sidebar share
 * it. Request-scoped through React's `cache()`, never module state.
 */
export const getRequestDashboard = cache(async () => getDashboard(await getUseCaseContext()));
