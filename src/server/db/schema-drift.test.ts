import path from "node:path";
import { is } from "drizzle-orm";
import { SQLiteTable, getTableConfig } from "drizzle-orm/sqlite-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createTestDatabase,
  makeTempDir,
  removeDir,
  type TestDatabase,
} from "../test-support";
import { openDatabase } from "./client";
import { runMigrations } from "./migrate";
import * as schema from "./schema";

const tables = Object.values(schema).filter((v) =>
  is(v, SQLiteTable),
) as SQLiteTable[];

describe("migrations and schema", () => {
  let t: TestDatabase;
  beforeAll(async () => {
    t = await createTestDatabase();
  });
  afterAll(async () => {
    await t.cleanup();
  });

  it("covers every conceptual table", () => {
    expect(tables.map((x) => getTableConfig(x).name).sort()).toEqual(
      [
        "adventure",
        "ai_call_counter",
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
  });

  it("creates tables and columns that match the Drizzle schema", async () => {
    const client = t.client;
    const found = await client.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> '_migration'",
    );
    expect(found.rows.map((r) => String(r.name)).sort()).toEqual(
      tables.map((x) => getTableConfig(x).name).sort(),
    );

    for (const table of tables) {
      const config = getTableConfig(table);
      const compositePk = new Set(
        config.primaryKeys.flatMap((pk) => pk.columns.map((c) => c.name)),
      );
      const info = await client.execute(`PRAGMA table_info('${config.name}')`);
      const actual = info.rows.map((r) => ({
        name: String(r.name),
        type: String(r.type).toLowerCase(),
        notNull: Number(r.notnull) === 1,
        primary: Number(r.pk) > 0,
      }));
      const expected = config.columns.map((c) => ({
        name: c.name,
        type: c.getSQLType().toLowerCase(),
        notNull: c.notNull,
        primary: c.primary || compositePk.has(c.name),
      }));
      const byName = (a: { name: string }, b: { name: string }) =>
        a.name.localeCompare(b.name);
      expect(actual.sort(byName), `table ${config.name}`).toEqual(
        expected.sort(byName),
      );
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
    const client = t.client;
    const recorded = await client.execute("SELECT name FROM _migration");
    expect(recorded.rows.map((r) => String(r.name))).toEqual([
      "0001_initial.sql",
      "0002_boss_attempt.sql",
      "0003_ai_usage.sql",
    ]);
    expect(await runMigrations(client)).toEqual([]);
  });

  it("creates and migrates a missing database on first use", async () => {
    const dir = await makeTempDir();
    try {
      const url = `file:${path.join(dir, "nested", "new.db").replace(/\\/g, "/")}`;
      const database = await openDatabase(url);
      const rows = await database.client.execute(
        "SELECT count(*) AS n FROM _migration",
      );
      expect(Number(rows.rows[0].n)).toBe(3);
      database.close();
    } finally {
      await removeDir(dir);
    }
  });

  it("refuses non-file database URLs", async () => {
    await expect(openDatabase("libsql://example.turso.io")).rejects.toThrow();
  });
});
