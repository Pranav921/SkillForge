// PostgreSQL migration runner and app-role setup, shared by the npm commands
// (`db:migrate`, `db:setup-app-role`) and the test harness.
//
// Connection URLs and passwords are never printed: callers print only file
// names, counts and `describeError(...)`, which exposes a short error code and
// never the driver's message (which can quote connection details or SQL).
import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { CA_SETTING, databaseTls, refusalMessage } from "./db-tls.mjs";

export const PG_MIGRATIONS_DIR = fileURLToPath(
  new URL("../../src/server/db/pg-migrations", import.meta.url),
);

const MIGRATION_FILE = /^\d{4}_[a-z0-9_]+\.sql$/;

/** Arbitrary constant key of the advisory lock that serialises migration runs. */
const ADVISORY_LOCK_KEY = 727001001;

/** One connection only: the session-level advisory lock lives on it. */
function connect(url) {
  const tls = databaseTls(url, process.env[CA_SETTING]);
  if (tls.refused) throw new Error(refusalMessage(tls.refused, "SKILLFORGE_DATABASE_ADMIN_URL"));
  return postgres(url, {
    ...tls,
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

const SCRAM_ITERATIONS = 4096;

/**
 * The SCRAM-SHA-256 verifier PostgreSQL stores for `password` (RFC 5802, RFC
 * 7677), computed here so the password itself never leaves this process. The
 * password's bytes are used as they are, as postgres.js does when it logs in.
 */
function scramVerifier(password) {
  const salt = randomBytes(16);
  const salted = pbkdf2Sync(password, salt, SCRAM_ITERATIONS, 32, "sha256");
  const hmac = (text) => createHmac("sha256", salted).update(text).digest();
  const storedKey = createHash("sha256").update(hmac("Client Key")).digest("base64");
  const serverKey = hmac("Server Key").toString("base64");
  return `SCRAM-SHA-256$${SCRAM_ITERATIONS}:${salt.toString("base64")}$${storedKey}:${serverKey}`;
}

/**
 * The statement that sets the app role's password. It carries only the verifier,
 * whose characters (base64, `$`, `:`, `-`) cannot end the SQL literal.
 */
export function appRolePasswordStatement(password) {
  return `ALTER ROLE skillforge_app WITH LOGIN PASSWORD '${scramVerifier(password)}'`;
}

/**
 * Lets `skillforge_app` log in with `password`, which is never sent to the
 * server (and so cannot reach its logs).
 * Returns false when the role does not exist yet (run the migrations first).
 */
export async function setAppRolePassword(url, password) {
  const sql = connect(url);
  try {
    const exists = await sql`SELECT 1 FROM pg_roles WHERE rolname = 'skillforge_app'`;
    if (exists.length === 0) return false;
    await sql.unsafe(appRolePasswordStatement(password));
    return true;
  } finally {
    await sql.end({ timeout: 5 });
  }
}
