import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import postgres, { type Sql, type TransactionSql } from "postgres";
import { inject } from "vitest";
import {
  APP_ROLE,
  TEST_APP_ROLE_PASSWORD,
  testAdminUrl,
  urlForDatabase,
  urlForRole,
} from "../test-setup/pg-config";
import { openDatabase, type AppDb, type Database } from "./db/client";
import { learner } from "./db/schema";
import { contextFor, resolveLearner, type Learner } from "./learner";
import type { UseCaseContext } from "./use-cases/result";

// The one test-support module: PostgreSQL test databases and helpers. Each test
// database is a clone of the migrated template that the Vitest global setup
// created for this run. Real local PostgreSQL only; no mocks, no internet.

export type { Sql, TransactionSql };

export interface PgTestDatabase {
  name: string;
  /** Owner connection URL (bypasses RLS). For setup, assertions and migration tests. */
  adminUrl: string;
  /** `skillforge_app` connection URL (RLS applies). */
  appUrl: string;
  /** Owner connection: setup and assertions. It bypasses RLS. */
  admin: Sql;
  /** `skillforge_app` connection, one connection only: the code under test. RLS applies. */
  app: Sql;
  /** An extra connection as `skillforge_app`, closed by `cleanup()`. */
  connectApp(max?: number): Sql;
  /** An extra owner connection, closed by `cleanup()`. */
  connectAdmin(max?: number): Sql;
  cleanup(): Promise<void>;
}

function connect(url: string, max: number): Sql {
  return postgres(url, {
    max,
    prepare: false,
    connect_timeout: 10,
    onnotice: () => {},
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A short-lived connection to the maintenance database for CREATE/DROP DATABASE. */
async function withMaintenance<T>(fn: (sql: Sql) => Promise<T>): Promise<T> {
  const sql = connect(testAdminUrl(), 1);
  try {
    return await fn(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

let counter = 0;
function newName(kind: string): string {
  counter += 1;
  return `skillforge_${kind}_${process.pid}_${Date.now()}_${counter}`;
}

/** An empty database (no schema, nothing migrated) and its owner URL. */
export async function createEmptyPgDatabase(): Promise<{
  name: string;
  adminUrl: string;
  cleanup(): Promise<void>;
}> {
  const name = newName("empty");
  await withMaintenance((sql) => sql.unsafe(`CREATE DATABASE ${name}`));
  return {
    name,
    adminUrl: urlForDatabase(testAdminUrl(), name),
    cleanup: () => dropDatabase(name),
  };
}

async function dropDatabase(name: string): Promise<void> {
  await withMaintenance((sql) =>
    sql.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`),
  );
}

/** A fresh database cloned from the migrated template, with its connections. */
export async function createPgTestDatabase(): Promise<PgTestDatabase> {
  const template = inject("skillforgePgTemplate");
  const name = newName("t");
  // Concurrent clones of one template can briefly report it as in use.
  for (let attempt = 0; ; attempt++) {
    try {
      await withMaintenance((sql) =>
        sql.unsafe(`CREATE DATABASE ${name} TEMPLATE ${template}`),
      );
      break;
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code !== "55006" || attempt >= 50) throw error;
      await sleep(100);
    }
  }

  const adminUrl = urlForDatabase(testAdminUrl(), name);
  const appUrl = urlForRole(adminUrl, APP_ROLE, TEST_APP_ROLE_PASSWORD);
  const open: Sql[] = [];
  const track = (sql: Sql) => {
    open.push(sql);
    return sql;
  };
  return {
    name,
    adminUrl,
    appUrl,
    admin: track(connect(adminUrl, 4)),
    app: track(connect(appUrl, 1)),
    connectApp: (max = 1) => track(connect(appUrl, max)),
    connectAdmin: (max = 1) => track(connect(adminUrl, max)),
    async cleanup() {
      await Promise.all(open.map((sql) => sql.end({ timeout: 5 }).catch(() => undefined)));
      await dropDatabase(name);
    },
  };
}

/** Binds the transaction to a Learner, the way the application does. */
export async function bindLearner(tx: Sql | TransactionSql, learnerId: string): Promise<void> {
  await tx`SELECT set_config('skillforge.learner_id', ${learnerId}, true)`;
}

export interface SeededAdventure {
  learnerId: string;
  adventureId: string;
  skillIds: [string, string];
  /** Lesson key is the first Skill's id. */
  questVersionIds: [string, string];
  attemptId: string;
  completionId: string;
  /** The Boss Quest key is the Adventure id. */
  bossQuestVersionId: string;
  bossAttemptId: string;
  bossPartCompletionId: string;
}

/**
 * Inserts a Learner who owns one full Adventure, through the owner connection
 * (which bypasses RLS): two Skills with a Prerequisite, a Lesson, a Quest
 * version per Skill, an Attempt, a Completion, a Boss Quest with a version, a
 * Boss Attempt and a Boss part completion.
 */
export async function seedLearnerWithAdventure(
  admin: Sql,
  learnerId: string = randomUUID(),
): Promise<SeededAdventure> {
  const ids: SeededAdventure = {
    learnerId,
    adventureId: randomUUID(),
    skillIds: [randomUUID(), randomUUID()],
    questVersionIds: [randomUUID(), randomUUID()],
    attemptId: randomUUID(),
    completionId: randomUUID(),
    bossQuestVersionId: randomUUID(),
    bossAttemptId: randomUUID(),
    bossPartCompletionId: randomUUID(),
  };
  await admin.begin(async (tx) => {
    await tx`INSERT INTO skillforge.learner (id, created_at) VALUES (${learnerId}, now())`;
    await tx`INSERT INTO skillforge.adventure
      (id, learner_id, name, goal, starting_difficulty, background, source, created_at, last_played_at)
      VALUES (${ids.adventureId}, ${learnerId}, 'Adventure', 'Goal', 'Beginner', NULL, 'generated', now(), now())`;
    for (const [i, skillId] of ids.skillIds.entries()) {
      await tx`INSERT INTO skillforge.skill
        (id, adventure_id, position, name, description, objectives, tier, quest_type, content_state)
        VALUES (${skillId}, ${ids.adventureId}, ${i + 1}, ${`Skill ${i + 1}`}, 'Description',
          ${tx.json(["Objective"])}, 1, 'knowledge', 'generated')`;
      await tx`INSERT INTO skillforge.quest_version
        (id, skill_id, version, content, is_current, created_at)
        VALUES (${ids.questVersionIds[i]}, ${skillId}, 1, ${tx.json({ questions: [] })}, true, now())`;
    }
    await tx`INSERT INTO skillforge.prerequisite (skill_id, prerequisite_skill_id)
      VALUES (${ids.skillIds[1]}, ${ids.skillIds[0]})`;
    await tx`INSERT INTO skillforge.lesson (skill_id, body, search_phrases, links)
      VALUES (${ids.skillIds[0]}, 'Body', ${tx.json(["phrase"])}, NULL)`;
    await tx`INSERT INTO skillforge.attempt
      (id, skill_id, quest_version_id, shown_order, chosen_options, score, passed, created_at)
      VALUES (${ids.attemptId}, ${ids.skillIds[0]}, ${ids.questVersionIds[0]},
        ${tx.json([])}, ${tx.json([])}, 5, true, now())`;
    await tx`INSERT INTO skillforge.completion (id, skill_id, kind, reflection, completed_at)
      VALUES (${ids.completionId}, ${ids.skillIds[0]}, 'verified', NULL, now())`;
    await tx`INSERT INTO skillforge.boss_quest (adventure_id, name, description, capstone_task)
      VALUES (${ids.adventureId}, 'Boss', 'Description', 'Task')`;
    await tx`INSERT INTO skillforge.boss_quest_version
      (id, adventure_id, version, content, is_current, created_at)
      VALUES (${ids.bossQuestVersionId}, ${ids.adventureId}, 1, ${tx.json({ questions: [] })}, true, now())`;
    await tx`INSERT INTO skillforge.boss_attempt
      (id, adventure_id, boss_quest_version_id, shown_order, chosen_options, score, passed, created_at)
      VALUES (${ids.bossAttemptId}, ${ids.adventureId}, ${ids.bossQuestVersionId},
        ${tx.json([])}, ${tx.json([])}, 5, true, now())`;
    await tx`INSERT INTO skillforge.boss_part_completion
      (id, adventure_id, part, completed_at, reflection)
      VALUES (${ids.bossPartCompletionId}, ${ids.adventureId}, 'knowledge', now(), NULL)`;
  });
  return ids;
}

// ------------------------------------------------------------------ use cases

export interface TestDatabase {
  /**
   * Drizzle over the OWNER connection (bypasses RLS), with `skillforge` on its
   * search path: for setup and assertions only, never for the code under test.
   */
  db: AppDb;
  /** Drizzle over the `skillforge_app` connection (RLS applies): what use cases run on. */
  appDb: AppDb;
  /** The raw database behind this test: connections and URLs. */
  pg: PgTestDatabase;
  cleanup(): Promise<void>;
}

const appDbOf = new WeakMap<AppDb, AppDb>();

/** A fresh, migrated PostgreSQL database for one test file or test. No network. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const pg = await createPgTestDatabase();
  // Raw statements in tests may name tables without the schema.
  const owner = openOwnerWithSearchPath(pg.adminUrl);
  const app: Database = openDatabase(pg.appUrl, { max: 8 });
  appDbOf.set(owner.db, app.db);
  return {
    db: owner.db,
    appDb: app.db,
    pg,
    async cleanup() {
      await Promise.all([
        owner.close().catch(() => undefined),
        app.close().catch(() => undefined),
      ]);
      await pg.cleanup();
    },
  };
}

function openOwnerWithSearchPath(adminUrl: string): Database {
  const url = new URL(adminUrl);
  url.searchParams.set("search_path", "skillforge,public");
  return openDatabase(url.toString(), { max: 4 });
}

/** The one Learner most use-case tests act as. */
export const LOCAL_LEARNER_ID = "local";

/**
 * A context for the server-resolved (local) Learner, on the app-role
 * connection. `db` is the owner database of `createTestDatabase()`.
 */
export async function localContext(db: AppDb): Promise<UseCaseContext> {
  const appDb = appDbOf.get(db);
  if (!appDb) throw new Error("localContext needs the db of createTestDatabase().");
  const who = await resolveLearner(appDb, LOCAL_LEARNER_ID, async () => true);
  return contextFor(appDb, who!);
}

/**
 * A context for a Learner whose row already exists, on the app-role connection.
 * `db` is the owner database of `createTestDatabase()`.
 */
export function withLearner(db: AppDb, who: Learner): UseCaseContext {
  const appDb = appDbOf.get(db);
  if (!appDb) throw new Error("withLearner needs the db of createTestDatabase().");
  return contextFor(appDb, who);
}

/** A context for any Learner id, creating that Learner (as the app role does). */
export async function learnerContext(
  t: TestDatabase,
  learnerId: string,
): Promise<UseCaseContext> {
  const ctx = contextFor(t.appDb, { id: learnerId, createdAt: new Date() });
  await ctx.tx((tx) =>
    tx.insert(learner).values({ id: learnerId, createdAt: new Date() }).onConflictDoNothing(),
  );
  return ctx;
}

// ------------------------------------------------------------------ AI usage

/**
 * `SKILLFORGE_AI_PRICES` for tests that run a paid provider's adapter or a mock
 * in its place: without a price the default spend cap makes AI unavailable.
 */
export const TEST_AI_PRICES = JSON.stringify({
  "gemini-3.8-flash": { inputPerMTok: 0, outputPerMTok: 0 },
  "claude-sonnet-4-6": { inputPerMTok: 0, outputPerMTok: 0 },
  "claude-sonnet-5-5": { inputPerMTok: 0, outputPerMTok: 0 },
});

/**
 * Empties every AI usage table (the day's global totals, the per-Learner counters
 * and the leases), so a test starts with the full daily allowance. `db` is the
 * owner database of `createTestDatabase()`.
 */
export async function resetAiUsage(db: AppDb): Promise<void> {
  await db.execute(sql`DELETE FROM skillforge.ai_lease`);
  await db.execute(sql`DELETE FROM skillforge.ai_learner_counter`);
  await db.execute(sql`DELETE FROM skillforge.ai_call_counter`);
  await db.execute(sql`UPDATE skillforge.ai_control SET disabled = false`);
}

// ------------------------------------------------------------ temp directories

const TEST_ROOT = path.join(tmpdir(), "skillforge-tests");
const STALE_MS = 60 * 60 * 1000;

/** A fresh temporary directory, under the OS temp folder. */
export async function makeTempDir(): Promise<string> {
  await mkdir(TEST_ROOT, { recursive: true });
  await sweepStale();
  return mkdtemp(path.join(TEST_ROOT, "dir-"));
}

/** Removes a directory if possible; leftovers older than an hour are swept later. */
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
