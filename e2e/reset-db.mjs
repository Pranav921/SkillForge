// Runs before a Playwright web server starts: browser tests always begin on a
// fresh PostgreSQL database. The tests use their own databases, never the
// development one. The database is dropped, recreated and migrated, and the
// `skillforge_app` role is given the local test password (the same one Vitest
// uses; a role's password is cluster-wide, so a running dev server keeps working).
// Local only: it connects to the Docker database from compose.yaml.
// Usage: node e2e/reset-db.mjs skillforge_e2e[_name]
import postgres from "postgres";
import { runPgMigrations, setAppRolePassword } from "../scripts/lib/pg-migrate.mjs";

// Keep in sync with src/test-setup/pg-config.ts.
const DEFAULT_ADMIN_URL = "postgres://postgres:postgres@127.0.0.1:54329/postgres";
const APP_ROLE_PASSWORD = "skillforge-app-local-test-only";

const name = process.argv[2];
if (!name || !/^skillforge_e2e[a-z_]*$/.test(name)) {
  console.error("Usage: node e2e/reset-db.mjs skillforge_e2e[_name]");
  process.exit(1);
}

const adminUrl = process.env.SKILLFORGE_TEST_DATABASE_ADMIN_URL || DEFAULT_ADMIN_URL;
const forDatabase = (database) => {
  const url = new URL(adminUrl);
  url.pathname = `/${database}`;
  return url.toString();
};

const maintenance = postgres(adminUrl, {
  max: 1,
  prepare: false,
  connect_timeout: 10,
  onnotice: () => {},
});
try {
  await maintenance.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await maintenance.unsafe(`CREATE DATABASE ${name}`);
  await runPgMigrations(forDatabase(name));
  if (!(await setAppRolePassword(adminUrl, APP_ROLE_PASSWORD))) {
    throw new Error("The migrations did not create the skillforge_app role.");
  }
} catch (error) {
  // The driver's message can quote the connection URL; print the code only.
  const code = error && typeof error === "object" ? error.code : undefined;
  console.error(
    `Could not reset ${name} (${typeof code === "string" ? code : "unexpected error"}). Is the local database running? Try \`npm run db:up\`.`,
  );
  process.exit(1);
} finally {
  await maintenance.end({ timeout: 5 });
}
