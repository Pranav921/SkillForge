import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Used only by `npm run evaluate`. It is separate from vitest.config.mts, so
// `npm test` and every check never run the evaluation, and it has no network
// guard because the evaluation really calls the configured provider (after
// the owner confirms).
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/server/evaluation/run-evaluation.eval.ts"],
    // A real run can take many minutes; 0 means no limit.
    testTimeout: 0,
    hookTimeout: 0,
    disableConsoleIntercept: true,
    reporters: ["verbose"],
  },
});
