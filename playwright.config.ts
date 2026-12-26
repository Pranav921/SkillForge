import { defineConfig, devices } from "@playwright/test";

import { authStateFile } from "./e2e/auth-state";
import {
  APP_ROLE,
  DEFAULT_TEST_ADMIN_URL,
  TEST_APP_ROLE_PASSWORD,
  urlForDatabase,
  urlForRole,
} from "./src/test-setup/pg-config";

const PORT = 3100;
const AI_PORT = 3101;

// Each server has its own PostgreSQL database (created by e2e/reset-db.mjs) and
// connects as the least-privileged `skillforge_app` role, with the local-only
// password every local run shares.
const appUrlFor = (database: string) =>
  urlForRole(
    urlForDatabase(process.env.SKILLFORGE_TEST_DATABASE_ADMIN_URL || DEFAULT_TEST_ADMIN_URL, database),
    APP_ROLE,
    TEST_APP_ROLE_PASSWORD,
  );
export const E2E_DATABASE_URL = appUrlFor("skillforge_e2e");
export const E2E_AI_DATABASE_URL = appUrlFor("skillforge_e2e_ai");

// Next.js fills any variable that is absent from the process environment from
// the owner's .env.local. So both servers set every setting, empty unless the
// server chooses a value. The app reads empty as unset, so no key, limit or
// price of the owner's reaches a test server, and the defaults apply.
const BLANK_SETTINGS = {
  SKILLFORGE_AI_PROVIDER: "",
  SKILLFORGE_AI_FIXTURE_ENABLED: "",
  SKILLFORGE_GEMINI_API_KEY: "",
  SKILLFORGE_GEMINI_MODEL: "",
  SKILLFORGE_GEMINI_THINKING_LEVEL: "",
  SKILLFORGE_ANTHROPIC_API_KEY: "",
  SKILLFORGE_ANTHROPIC_MODEL: "",
  SKILLFORGE_ANTHROPIC_EFFORT: "",
  SKILLFORGE_AI_DAILY_CAP: "",
  SKILLFORGE_AI_DAILY_CAP_PER_LEARNER: "",
  SKILLFORGE_AI_DAILY_BUDGET_USD: "",
  SKILLFORGE_AI_MAX_CONCURRENT_PER_LEARNER: "",
  SKILLFORGE_AI_MAX_CONCURRENT: "",
  SKILLFORGE_AI_DISABLED: "",
  SKILLFORGE_AI_PREFETCH: "",
  SKILLFORGE_AI_TIMEOUT_MS: "",
  SKILLFORGE_AI_PRICES: "",
  SKILLFORGE_AI_MAX_OUTPUT_TOKENS_OUTLINE: "",
  SKILLFORGE_AI_MAX_OUTPUT_TOKENS_SKILL_CONTENT: "",
  SKILLFORGE_AI_MAX_OUTPUT_TOKENS_BOSS_QUEST: "",
  SKILLFORGE_ALLOWED_HOSTS: "",
  SKILLFORGE_OFFER_SAMPLE: "",
  SKILLFORGE_EVAL_CONFIRM: "",
  SKILLFORGE_EVAL_KEEP_RAW: "",
  SKILLFORGE_EVAL_SET: "",
  SKILLFORGE_SCAN_SENTINEL: "",
  SKILLFORGE_AUTH_PROVIDER: "",
  SKILLFORGE_AUTH_TEST_ENABLED: "",
  NEXT_PUBLIC_SUPABASE_URL: "",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
  SUPABASE_SECRET_KEY: "",
  CRON_SECRET: "",
};

// Both servers sign in through the test-only auth provider.
const TEST_AUTH = {
  SKILLFORGE_AUTH_PROVIDER: "test",
  SKILLFORGE_AUTH_TEST_ENABLED: "1",
};

// Two servers, so the tests cover both ways the app can run. The `chromium`
// project runs with no AI provider; `chromium-ai` runs with the test-only
// `fixture` provider (specs in e2e/ai/). Each has its own database and build
// folder.
export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  fullyParallel: false,
  globalSetup: "./e2e/global-setup.ts",
  reporter: "list",
  use: {
    trace: "retain-on-failure",
    // Forge follows the system; the suite and the evidence journey run dark.
    // Light is covered by specs that set `colorScheme: "light"`.
    colorScheme: "dark",
  },
  projects: [
    {
      name: "chromium",
      testIgnore: "**/ai/**",
      use: {
        ...devices["Desktop Chrome"],
        baseURL: `http://127.0.0.1:${PORT}`,
        // Signed in by the global setup.
        storageState: authStateFile(PORT),
      },
    },
    {
      name: "chromium-ai",
      testMatch: "**/ai/**/*.spec.ts",
      use: {
        ...devices["Desktop Chrome"],
        baseURL: `http://127.0.0.1:${AI_PORT}`,
        storageState: authStateFile(AI_PORT),
      },
    },
  ],
  webServer: [
    {
      // The development server is used because production builds refuse the
      // test-only `fixture` AI provider.
      // The reset script deletes the tests' own database file first.
      command: `node e2e/reset-db.mjs skillforge_e2e && npm run dev -- --port ${PORT}`,
      // Waiting for the home page waits for the first compile; the database is
      // created and migrated before the server starts.
      url: `http://127.0.0.1:${PORT}`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        ...BLANK_SETTINGS,
        ...TEST_AUTH,
        SKILLFORGE_AI_PROVIDER: "none",
        // Lets the earlier browser tests keep starting the sample tree.
        SKILLFORGE_OFFER_SAMPLE: "1",
        SKILLFORGE_DATABASE_URL: E2E_DATABASE_URL,
        // Its own build folder (Next.js allows one `next dev` per folder), so the
        // tests can run beside a manual `npm run dev`.
        SKILLFORGE_DIST_DIR: ".next-e2e",
        // No dev filesystem cache, so no stylesheet from an earlier run is served.
        SKILLFORGE_DEV_CACHE: "off",
      },
    },
    {
      command: `node e2e/reset-db.mjs skillforge_e2e_ai && npm run dev -- --port ${AI_PORT}`,
      url: `http://127.0.0.1:${AI_PORT}`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        ...BLANK_SETTINGS,
        ...TEST_AUTH,
        SKILLFORGE_AI_PROVIDER: "fixture",
        // The fixture provider is honoured only with this test flag.
        SKILLFORGE_AI_FIXTURE_ENABLED: "1",
        SKILLFORGE_AI_DAILY_CAP: "500",
        // One signed-in Learner makes every call of every spec, so the per-Learner
        // cap must not be the thing the specs hit.
        SKILLFORGE_AI_DAILY_CAP_PER_LEARNER: "500",
        SKILLFORGE_DATABASE_URL: E2E_AI_DATABASE_URL,
        SKILLFORGE_DIST_DIR: ".next-e2e-ai",
        SKILLFORGE_DEV_CACHE: "off",
      },
    },
  ],
});
