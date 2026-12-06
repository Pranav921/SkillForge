// Shared constants for the PostgreSQL test harness. LOCAL ONLY: the defaults
// below point at the Docker database from compose.yaml on 127.0.0.1 and are
// never used against any hosted database.

export const DEFAULT_TEST_ADMIN_URL =
  "postgres://postgres:postgres@127.0.0.1:54329/postgres";

/** The password the test setup gives the `skillforge_app` role (local only). */
export const TEST_APP_ROLE_PASSWORD = "skillforge-app-local-test-only";

export const APP_ROLE = "skillforge_app";

/** The admin URL tests use; SKILLFORGE_TEST_DATABASE_ADMIN_URL overrides the default. */
export function testAdminUrl(): string {
  return process.env.SKILLFORGE_TEST_DATABASE_ADMIN_URL || DEFAULT_TEST_ADMIN_URL;
}

/** The same server, a different database name. */
export function urlForDatabase(baseUrl: string, database: string): string {
  const url = new URL(baseUrl);
  url.pathname = `/${database}`;
  return url.toString();
}

/** The same server and database, logging in as another role. */
export function urlForRole(
  baseUrl: string,
  role: string,
  password: string,
): string {
  const url = new URL(baseUrl);
  url.username = role;
  url.password = password;
  return url.toString();
}
