// PostgreSQL migration runner and app-role setup, shared by the npm commands
// (`db:migrate`, `db:setup-app-role`) and the test harness.
//
// Connection URLs and passwords are never printed: callers print only file
// names, counts and `describeError(...)`, which exposes a short error code and
// never the driver's message (which can quote connection details or SQL).
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

export const PG_MIGRATIONS_DIR = fileURLToPath(
  new URL("../../src/server/db/pg-migrations", import.meta.url),
);

const MIGRATION_FILE = /^\d{4}_[a-z0-9_]+\.sql$/;

/** Arbitrary constant key of the advisory lock that serialises migration runs. */
const ADVISORY_LOCK_KEY = 727001001;

/** One connection only: the session-level advisory lock lives on it. */
function connect(url) {
  return postgres(url, {
    max: 1,
    prepare: false,
    connect_timeout: 10,
    onnotice: () => {},
  });
}

/** A short, safe description of a failure: the error code, never its message. */
export function describeError(error) {
  const code = error && typeof error === "object" ? error.code : undefined;
  return typeof code === "string" && /^[A-Za-z0-9_]{1,32}$/.test(code)
    ? `error code ${code}`
    : "unexpected error";
}

/**
 * Applies the pending `NNNN_name.sql` files of `dir` in name order, each file
 * and its record in `skillforge._migration` in one transaction. A PostgreSQL
 * advisory lock makes simultaneous runs apply each file exactly once.
 * Returns the file names applied by this call.
 */
export async function runPgMigrations(url, dir = PG_MIGRATIONS_DIR) {
  const files = (await readdir(dir)).filter((f) => MIGRATION_FILE.test(f)).sort();
  const sql = connect(url);
  const applied = [];
  try {
    await sql.unsafe(`SELECT pg_advisory_lock(${ADVISORY_LOCK_KEY})`);
    try {
      await sql.unsafe(
        "CREATE SCHEMA IF NOT EXISTS skillforge;" +
          "CREATE TABLE IF NOT EXISTS skillforge._migration (" +
          "name text NOT NULL PRIMARY KEY, applied_at timestamptz NOT NULL)",
      );
      const done = new Set(
        (await sql`SELECT name FROM skillforge._migration`).map((r) => r.name),
      );
      for (const file of files) {
        if (done.has(file)) continue;
        const text = await readFile(path.join(dir, file), "utf8");
        await sql.begin(async (tx) => {
          await tx.unsafe(text);
          await tx`INSERT INTO skillforge._migration (name, applied_at) VALUES (${file}, now())`;
        });
        applied.push(file);
      }
    } finally {
      await sql.unsafe(`SELECT pg_advisory_unlock(${ADVISORY_LOCK_KEY})`).catch(() => {});
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
  return applied;
}

/**
 * Lets `skillforge_app` log in with `password`. The password is bound as a
 * parameter and quoted by the server, so it is never interpolated into SQL here.
 * Returns false when the role does not exist yet (run the migrations first).
 */
export async function setAppRolePassword(url, password) {
  const sql = connect(url);
  try {
    const exists = await sql`SELECT 1 FROM pg_roles WHERE rolname = 'skillforge_app'`;
    if (exists.length === 0) return false;
    const [{ stmt }] = await sql`
      SELECT format('ALTER ROLE skillforge_app WITH LOGIN PASSWORD %L', ${password}::text) AS stmt`;
    await sql.unsafe(stmt);
    return true;
  } finally {
    await sql.end({ timeout: 5 });
  }
}
