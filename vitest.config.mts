import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    // Blocks outbound requests to non-local hosts in every test.
    setupFiles: ["src/test-setup/vitest-setup.ts"],
    // Database tests create and migrate a file database; that is slow on Windows.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // Unit and integration tests live next to the code under src/.
    // Browser tests live in e2e/ and run only through Playwright.
    include: ["src/**/*.test.{ts,tsx}"],
    exclude: ["e2e/**", "node_modules/**"],
  },
});
