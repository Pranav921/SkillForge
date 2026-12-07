import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import { CA_SETTING, databaseTls, refusalMessage } from "../../../scripts/lib/db-tls.mjs";
import * as schema from "./schema";

export type AppDb = PostgresJsDatabase<typeof schema>;

/** The transaction every Learner query runs in. */
export type Tx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];

export interface Database {
  db: AppDb;
  /** The postgres.js pool behind `db`. */
  client: Sql;
  close(): Promise<void>;
}

/** The only message shown when the database is not configured. */
export const DATABASE_NOT_CONFIGURED = "SKILLFORGE_DATABASE_URL is not set.";

/** The app's connection URL: the `skillforge_app` role. Never the admin URL. */
export function databaseUrl(): string {
  const url = process.env.SKILLFORGE_DATABASE_URL;
  if (!url) throw new Error(DATABASE_NOT_CONFIGURED);
  return url;
}

/**
 * Opens a pool. postgres.js connects on first use, so nothing is contacted and
 * nothing is migrated here. `prepare: false` keeps it working behind a
 * transaction-mode pooler; the pool is small and idle connections close soon.
 * Errors are not given the URL: callers must not log the options.
 * A host other than loopback is reached over verified TLS only
 * (scripts/lib/db-tls.mjs).
 */
export function openDatabase(
  url: string,
  options: { max?: number; idleTimeout?: number } = {},
): Database {
  const tls = databaseTls(url, process.env[CA_SETTING]);
  if (tls.refused) throw new Error(refusalMessage(tls.refused, "SKILLFORGE_DATABASE_URL"));
  const client = postgres(url, {
    ...tls,
    max: options.max ?? 5,
    idle_timeout: options.idleTimeout ?? 20,
    connect_timeout: 10,
    prepare: false,
    onnotice: () => undefined,
  });
  return {
    db: drizzle(client, { schema }),
    client,
    close: () => client.end({ timeout: 5 }),
  };
}

const globalForDb = globalThis as unknown as { skillforgeDatabase?: Database };

/** The app's shared pool, created lazily once per server instance. */
export function getDatabase(): Database {
  globalForDb.skillforgeDatabase ??= openDatabase(databaseUrl());
  return globalForDb.skillforgeDatabase;
}

/**
 * Runs `fn` in a short transaction that first binds the Learner for row-level
 * security. The binding is transaction-local (`set_config(..., true)`), so it
 * never reaches the next user of a pooled connection. Keep the callback to
 * database work only: never call an AI provider inside it.
 */
export function inLearnerTransaction<T>(
  db: AppDb,
  learnerId: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('skillforge.learner_id', ${learnerId}, true)`);
    return fn(tx);
  });
}
