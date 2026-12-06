import postgres from "postgres";
import type { TestProject } from "vitest/node";
import { runPgMigrations, setAppRolePassword } from "../../scripts/lib/pg-migrate.mjs";
import { TEST_APP_ROLE_PASSWORD, testAdminUrl, urlForDatabase } from "./pg-config";

// Vitest global setup: once per run, create a migrated template database that
// every PostgreSQL test clones, and make `skillforge_app` able to log in with
// the fixed local test password. Runs in the main process, before any test.

declare module "vitest" {
  export interface ProvidedContext {
    /** Name of this run's migrated template database. */
    skillforgePgTemplate: string;
  }
}

const UNREACHABLE =
  "PostgreSQL is not reachable. Start the local database with `npm run db:up` and run the tests again. " +
  "PostgreSQL tests never skip silently.";

export default async function setup(project: TestProject) {
  const adminUrl = testAdminUrl();
  const template = `skillforge_tpl_${process.pid}_${Date.now()}`;

  const admin = postgres(adminUrl, {
    max: 1,
    prepare: false,
    connect_timeout: 5,
    onnotice: () => {},
  });
  try {
    try {
      await admin`SELECT 1`;
    } catch {
      // The driver's message can quote the connection URL; show ours only.
      throw new Error(UNREACHABLE);
    }
    await admin.unsafe(`CREATE DATABASE ${template}`);
    await runPgMigrations(urlForDatabase(adminUrl, template));
    if (!(await setAppRolePassword(adminUrl, TEST_APP_ROLE_PASSWORD))) {
      throw new Error("The migrations did not create the skillforge_app role.");
    }
  } catch (error) {
    await admin
      .unsafe(`DROP DATABASE IF EXISTS ${template} WITH (FORCE)`)
      .catch(() => undefined);
    await admin.end({ timeout: 5 });
    throw error;
  }

  project.provide("skillforgePgTemplate", template);

  return async () => {
    try {
      await admin.unsafe(`DROP DATABASE IF EXISTS ${template} WITH (FORCE)`);
    } finally {
      await admin.end({ timeout: 5 });
    }
  };
}
