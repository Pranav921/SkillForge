import { mkdir, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Client } from "@libsql/client";
import { openDatabase, type AppDb } from "./db/client";
import { resolveLearner } from "./learner";
import type { UseCaseContext } from "./use-cases/result";

export interface TestDatabase {
  db: AppDb;
  client: Client;
  url: string;
  cleanup(): Promise<void>;
}

const TEST_ROOT = path.join(tmpdir(), "skillforge-tests");
const STALE_MS = 60 * 60 * 1000;

/** A fresh temporary directory for one test database, under the OS temp folder. */
export async function makeTempDir(): Promise<string> {
  await mkdir(TEST_ROOT, { recursive: true });
  await sweepStale();
  return mkdtemp(path.join(TEST_ROOT, "db-"));
}

/**
 * Windows keeps a closed database file locked until the process exits, so a
 * test cannot always delete its own directory. Remove it if possible, and
 * sweep leftovers from earlier runs (older than an hour) before each new one.
 */
export async function removeDir(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true }).catch(() => undefined);
}

async function sweepStale(): Promise<void> {
  try {
    for (const name of await readdir(TEST_ROOT)) {
      const dir = path.join(TEST_ROOT, name);
      const info = await stat(dir);
      if (Date.now() - info.mtimeMs > STALE_MS) await removeDir(dir);
    }
  } catch {
    // Best effort only.
  }
}

/** A fresh, migrated database in its own temporary directory. No network. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const dir = await makeTempDir();
  const url = `file:${path.join(dir, "test.db").replace(/\\/g, "/")}`;
  const database = await openDatabase(url);
  return {
    db: database.db,
    client: database.client,
    url,
    async cleanup() {
      database.close();
      await removeDir(dir);
    },
  };
}

/** A context for the server-resolved (local) Learner. */
export async function localContext(db: AppDb): Promise<UseCaseContext> {
  return { db, learner: await resolveLearner(db) };
}
