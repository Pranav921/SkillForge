import { mkdirSync } from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { runMigrations } from "./migrate";
import * as schema from "./schema";

export type AppDb = LibSQLDatabase<typeof schema>;

export interface Database {
  db: AppDb;
  /** The raw libSQL client, for migrations and schema checks. */
  client: Client;
  close(): void;
}

/** Local file, excluded from git (`*.db`). Override with SKILLFORGE_DATABASE_URL. */
export const DEFAULT_DATABASE_URL = "file:./data/skillforge.db";

export function databaseUrl(): string {
  return process.env.SKILLFORGE_DATABASE_URL || DEFAULT_DATABASE_URL;
}

/**
 * Opens a local libSQL file database, enforces foreign keys and applies any
 * pending migrations. Only `file:` URLs are accepted (no hosted database yet).
 *
 * The client uses a single connection (`concurrency: 1`), so the foreign-key
 * pragma set here covers every statement. Multi-statement writes use
 * `db.batch`, which runs on that connection without opening another.
 */
export async function openDatabase(
  url: string = databaseUrl(),
  options: { migrationsDir?: string } = {},
): Promise<Database> {
  if (!url.startsWith("file:")) {
    throw new Error("Only file: database URLs are supported.");
  }
  const filePath = url.slice("file:".length).split("?")[0];
  if (filePath && filePath !== ":memory:" && !filePath.startsWith("//")) {
    mkdirSync(path.dirname(path.resolve(filePath)), { recursive: true });
  }

  const client = createClient({ url, concurrency: 1 });
  try {
    await client.execute("PRAGMA foreign_keys = ON");
    const fk = await client.execute("PRAGMA foreign_keys");
    if (Number(fk.rows[0]?.foreign_keys) !== 1) {
      throw new Error("Could not enable foreign key enforcement.");
    }
    await runMigrations(client, options.migrationsDir);
  } catch (e) {
    client.close();
    throw e;
  }
  return {
    db: drizzle(client, { schema }),
    client,
    close: () => client.close(),
  };
}

const globalForDb = globalThis as unknown as {
  skillforgeDatabase?: Promise<Database>;
};

/** The app's shared database, created and migrated on first use. */
export function getDatabase(): Promise<Database> {
  globalForDb.skillforgeDatabase ??= openDatabase().catch((e) => {
    globalForDb.skillforgeDatabase = undefined;
    throw e;
  });
  return globalForDb.skillforgeDatabase;
}
