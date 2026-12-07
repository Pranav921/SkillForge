import { is } from "drizzle-orm";
import { PgTable, getTableConfig } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runPgMigrations } from "../../../scripts/lib/pg-migrate.mjs";
import { createTestDatabase, type TestDatabase } from "../test-support";
import { DATABASE_NOT_CONFIGURED, databaseUrl, openDatabase } from "./client";
import * as schema from "./schema";

const tables = Object.values(schema).filter((v) => is(v, PgTable)) as PgTable[];

describe("migrations and schema", () => {
  let t: TestDatabase;
  beforeAll(async () => {
    t = await createTestDatabase();
  });
  afterAll(async () => {
    await t.cleanup();
  });

  it("covers every conceptual table, in the skillforge schema", () => {
    expect(tables.map((x) => getTableConfig(x).name).sort()).toEqual(
      [
        "adventure",
        "ai_call_counter",
        "ai_control",
        "ai_learner_counter",
        "ai_lease",
        "ai_usage",
        "attempt",
        "boss_attempt",
        "boss_part_completion",
        "boss_quest",
        "boss_quest_version",
        "completion",
        "learner",
        "lesson",
        "prerequisite",
        "quest_version",
        "skill",
      ].sort(),
    );
    for (const table of tables) expect(getTableConfig(table).schema).toBe("skillforge");
  });

  it("creates tables, columns, keys and foreign keys that match the Drizzle schema", async () => {
    const found = await t.pg.admin`
      SELECT table_name AS name FROM information_schema.tables
      WHERE table_schema = 'skillforge' AND table_name <> '_migration'`;
    expect(found.map((r) => String(r.name)).sort()).toEqual(
      tables.map((x) => getTableConfig(x).name).sort(),
    );

    const primaryKeys = await t.pg.admin`
      SELECT kcu.table_name AS tbl, kcu.column_name AS col
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema
      WHERE tc.table_schema = 'skillforge' AND tc.constraint_type = 'PRIMARY KEY'`;
    const foreignKeys = await t.pg.admin`
      SELECT cl.relname AS tbl, a.attname AS col, fcl.relname AS ftbl, fa.attname AS fcol,
        c.confdeltype AS del
      FROM pg_constraint c
      JOIN pg_class cl ON cl.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = cl.relnamespace
      JOIN pg_class fcl ON fcl.oid = c.confrelid
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      JOIN pg_attribute fa ON fa.attrelid = c.confrelid AND fa.attnum = c.confkey[1]
      WHERE c.contype = 'f' AND n.nspname = 'skillforge'`;

    for (const table of tables) {
      const config = getTableConfig(table);
      const info = await t.pg.admin`
        SELECT column_name AS name, data_type AS type, is_nullable = 'NO' AS "notNull"
        FROM information_schema.columns
        WHERE table_schema = 'skillforge' AND table_name = ${config.name}`;
      const pk = new Set(
        primaryKeys.filter((r) => r.tbl === config.name).map((r) => String(r.col)),
      );
      const compositePk = new Set(
        config.primaryKeys.flatMap((k) => k.columns.map((c) => c.name)),
      );
      const actual = info.map((r) => ({
        name: String(r.name),
        type: String(r.type).toLowerCase(),
        notNull: Boolean(r.notNull),
        primary: pk.has(String(r.name)),
      }));
      const expected = config.columns.map((c) => ({
        name: c.name,
        type: c.getSQLType().toLowerCase(),
        notNull: c.notNull,
        primary: c.primary || compositePk.has(c.name),
      }));
      const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
      expect(actual.sort(byName), `table ${config.name}`).toEqual(expected.sort(byName));

      const actualFks = foreignKeys
        .filter((r) => r.tbl === config.name)
        .map((r) => `${r.col}->${r.ftbl}.${r.fcol}:${r.del}`)
        .sort();
      const expectedFks = config.foreignKeys
        .map((fk) => {
          const ref = fk.reference();
          const del = fk.onDelete === "cascade" ? "c" : fk.onDelete === "set null" ? "n" : "a";
          return `${ref.columns[0].name}->${getTableConfig(ref.foreignTable).name}.${ref.foreignColumns[0].name}:${del}`;
        })
        .sort();
      expect(actualFks, `foreign keys of ${config.name}`).toEqual(expectedFks);
    }
  });

  it("stores no XP or Level anywhere", async () => {
    for (const table of tables) {
      for (const c of getTableConfig(table).columns) {
        expect(c.name).not.toMatch(/xp|level/i);
      }
    }
  });

  it("records applied migrations and never re-runs them", async () => {
    const recorded = await t.pg.admin`SELECT name FROM skillforge._migration ORDER BY name`;
    expect(recorded.map((r) => String(r.name))).toEqual([
      "0001_baseline.sql",
      "0002_rls_policy_performance.sql",
      "0003_ai_usage_controls.sql",
    ]);
    expect(await runPgMigrations(t.pg.adminUrl)).toEqual([]);
  });

  // Replace the SQLite tests "creates and migrates a missing database on first
  // use" and "refuses non-file database URLs": nothing is migrated at runtime.
  it("never migrates or even connects when the app opens its database", async () => {
    const sessions = async () => {
      const [row] = await t.pg.admin`
        SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname = current_database() AND usename = 'skillforge_app'`;
      return Number(row.n);
    };
    const tableCount = async () => {
      const [row] = await t.pg.admin`
        SELECT count(*)::int AS n FROM information_schema.tables
        WHERE table_schema NOT IN ('pg_catalog', 'information_schema')`;
      return Number(row.n);
    };
    const sessionsBefore = await sessions();
    const tablesBefore = await tableCount();
    const database = openDatabase(t.pg.appUrl);
    try {
      // postgres.js connects on first use only: opening adds no session and no table.
      expect(await sessions()).toBe(sessionsBefore);
      expect(await tableCount()).toBe(tablesBefore);
      await database.client`SELECT 1`;
      expect(await sessions()).toBeGreaterThan(sessionsBefore);
      expect(await tableCount()).toBe(tablesBefore);
    } finally {
      await database.close();
    }
  });

  it("needs SKILLFORGE_DATABASE_URL and names no URL when it is missing", () => {
    const saved = process.env.SKILLFORGE_DATABASE_URL;
    delete process.env.SKILLFORGE_DATABASE_URL;
    try {
      expect(() => databaseUrl()).toThrow(DATABASE_NOT_CONFIGURED);
    } finally {
      if (saved !== undefined) process.env.SKILLFORGE_DATABASE_URL = saved;
    }
  });
});
