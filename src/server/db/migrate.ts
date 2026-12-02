import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Client } from "@libsql/client";

export const DEFAULT_MIGRATIONS_DIR = path.join(
  process.cwd(),
  "src",
  "server",
  "db",
  "migrations",
);

const MIGRATION_FILE = /^\d{4}_[a-z0-9_]+\.sql$/;

/**
 * Applies the committed SQL migration files in name order and records each one
 * in `_migration`, so a file never runs twice. Each file and its record are
 * applied in one transaction. Returns the names applied by this call.
 */
export async function runMigrations(
  client: Client,
  dir: string = DEFAULT_MIGRATIONS_DIR,
): Promise<string[]> {
  await client.execute(
    "CREATE TABLE IF NOT EXISTS _migration (name text NOT NULL PRIMARY KEY, applied_at integer NOT NULL)",
  );
  const done = await client.execute("SELECT name FROM _migration");
  const applied = new Set(done.rows.map((r) => String(r.name)));

  const files = (await readdir(dir)).filter((f) => MIGRATION_FILE.test(f)).sort();
  const ran: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(path.join(dir, file), "utf8");
    // File names match MIGRATION_FILE, so they are safe to inline.
    await client.executeMultiple(
      `BEGIN;\n${sql}\nINSERT INTO _migration (name, applied_at) VALUES ('${file}', ${Date.now()});\nCOMMIT;`,
    );
    ran.push(file);
  }
  return ran;
}
