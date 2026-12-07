import { getDatabase } from "../db/client";
import { createAiRuntime, type AiRuntime } from "./runtime";

const globalForAi = globalThis as unknown as {
  skillforgeAiRuntime?: Promise<AiRuntime>;
};

/**
 * The app's shared AI runtime, built once from the server environment. The
 * provider comes from configuration only; nothing a request carries can choose it.
 */
export function getAiRuntime(): Promise<AiRuntime> {
  globalForAi.skillforgeAiRuntime ??= Promise.resolve()
    .then(() => createAiRuntime({ db: getDatabase().db }))
    .catch((e) => {
      globalForAi.skillforgeAiRuntime = undefined;
      throw e;
    });
  return globalForAi.skillforgeAiRuntime;
}
