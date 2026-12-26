import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // Next.js resolves `server-only` to this file on the server; outside it the
      // package's default entry throws.
      "server-only": fileURLToPath(new URL("./node_modules/server-only/empty.js", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    // Blocks outbound requests to non-local hosts in every test.
    setupFiles: ["src/test-setup/vitest-setup.ts"],
    // Creates the migrated PostgreSQL template database each PostgreSQL test
    // clones; fails the whole run with a message naming `npm run db:up` when
    // the local database is not running.
    globalSetup: ["src/test-setup/pg-global-setup.ts"],
    // Database tests create and migrate a file database; that is slow on Windows.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // Unit and integration tests live next to the code under src/, and next to
    // the publication sync tool under scripts/publication/.
    // Browser tests live in e2e/ and run only through Playwright.
    include: ["src/**/*.test.{ts,tsx}", "scripts/publication/*.test.mjs"],
    exclude: ["e2e/**", "node_modules/**"],
  },
});
