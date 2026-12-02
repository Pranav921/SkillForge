import path from "node:path";
import { it } from "vitest";
import { getDatabase } from "../db/client";
import { createAiRuntime } from "../ai/runtime";
import { DEFAULT_RAW_DIR, DEFAULT_REPORTS_DIR, runEvaluation } from "./evaluation";

// The entry point of `npm run evaluate` (vitest.eval.config.mts). Its name does
// not end in `.test.ts`, so `npm test` never finds it. It is never started by a
// test, a check or another script.

/** Reads the same local env files the app uses. Variables already set win. */
function loadLocalEnv(): void {
  for (const file of [".env.local", ".env"]) {
    try {
      process.loadEnvFile(file);
    } catch {
      // The file is optional.
    }
  }
}

it("evaluation", async () => {
  loadLocalEnv();
  const { db } = await getDatabase();
  // Provider, model, prices and the daily cap all come from server configuration.
  const runtime = createAiRuntime({ db });
  const controller = new AbortController();
  process.once("SIGINT", () => controller.abort());
  await runEvaluation({
    runtime,
    db,
    env: process.env,
    reportsDir: path.resolve(DEFAULT_REPORTS_DIR),
    rawDir: path.resolve(DEFAULT_RAW_DIR),
    abortSignal: controller.signal,
    print: (line) => process.stdout.write(`${line}\n`),
  });
});
